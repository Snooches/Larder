'use strict';

// Larder barcode camera — owns the camera stream and the decode loop, and
// knows nothing about items. app.js starts it on a <video> and gets one callback
// per scanned EAN, and another listing any other codes currently in view.
//
// Decoding always uses the vendored zxing-wasm (see vendor/zxing) rather than
// the browser's own BarcodeDetector where one exists: that API is missing on
// desktop and unreliable across Android browsers, and one decoder means what
// works on the dev machine works the same on the phone.

const Scanner = (() => {
  const LIB = '/vendor/zxing/zxing-reader-3.1.9.js';
  const WASM = '/vendor/zxing/zxing-reader-3.1.9.wasm';

  // EANs identify a product by definition, so one is acted on as soon as it's
  // seen. Everything else might equally be a batch or shipping number that
  // differs on the next packet, so those are only offered for the user to pick.
  const COMMON = { tryHarder: true, tryRotate: true, tryInvert: false };
  const EAN = { ...COMMON, formats: ['EAN13', 'EAN8', 'UPCA'], maxNumberOfSymbols: 1 };
  const OTHER = {
    ...COMMON,
    formats: ['UPCE', 'ITF', 'Code128', 'Code39', 'Code93', 'DataBar', 'DataBarExp', 'DataBarLtd', 'DataMatrix', 'QRCode'],
    maxNumberOfSymbols: 5,
  };

  const FRAME_GAP_MS = 80;
  // A code stays "the one just scanned" until it's been out of sight this
  // long, so holding a packet in front of the camera counts as one scan.
  const FORGET_MS = 1500;
  const CONFIRM_MS = 1000;
  // Long enough to lower the phone and tap one, short enough that the previous
  // packet's codes are gone by the time the next one is in view.
  const OTHER_VISIBLE_MS = 6000;
  const MAX_CODE_LENGTH = 255; // Barcode.MaxLength on the backend

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  let session = 0; // bumped on every start/stop, so late async work can tell it's stale
  let stream = null;
  let paused = false;
  let heldUntil = 0;
  let lastReported = null;
  let lastSeenAt = 0;
  let others = new Map(); // code -> { code, format, reads, seenAt }
  let libPromise = null;
  let audio = null;

  /** About 1 MB, so only fetched once someone actually opens the scanner. */
  function loadLib() {
    libPromise ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = LIB;
      script.onload = resolve;
      script.onerror = () => reject(new Error('decoder failed to load'));
      document.head.append(script);
    }).then(() => ZXingWASM.prepareZXingModule({
      overrides: { locateFile: (path) => (path.endsWith('.wasm') ? WASM : path) },
      fireImmediately: true,
    })).catch((err) => { libPromise = null; throw err; });
    return libPromise;
  }

  /**
   * Only the part of the frame that's visible: object-fit: cover crops the
   * rest. `zoomed` takes the middle half of that at double size. Bars need
   * about three pixels each to be readable, and phones can't focus close
   * enough to always get that from a small packet otherwise.
   */
  function grabFrame(video, zoomed) {
    const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = video;
    if (!vw || !cw || !ch) return null;
    const scale = Math.max(cw / vw, ch / vh);
    const w = Math.round(cw / scale);
    const h = Math.round(ch / scale);
    canvas.width = w;
    canvas.height = h;
    const sw = zoomed ? w >> 1 : w;
    const sh = zoomed ? h >> 1 : h;
    // Whole pixels: a half-pixel offset resamples, which blurs thin bars together.
    ctx.drawImage(video, (vw - sw) >> 1, (vh - sh) >> 1, sw, sh, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  /**
   * GS1 codes on cartons bundle the product number with batch, date or weight,
   * e.g. "(01)14006381333938(17)270131(10)AB12". Only the number is the same on
   * the next delivery, so that's all that is kept.
   */
  function identifier(hit) {
    const gtin = hit.contentType === 'GS1' && /\(0[12]\)(\d{14})/.exec(hit.text)?.[1];
    return (gtin ? gtin.replace(/^0/, '') : hit.text).trim();
  }

  function noteOthers(hits, now, onOthers) {
    let changed = false;
    for (const hit of hits) {
      const code = identifier(hit);
      if (!code || code.length > MAX_CODE_LENGTH) continue;
      const known = others.get(code);
      const reads = known && now - known.seenAt < OTHER_VISIBLE_MS ? known.reads + 1 : 1;
      others.set(code, { code, format: ZXingWASM.formatToLabel(hit.format) ?? hit.format, reads, seenAt: now });
      if (reads === 2) changed = true; // read twice, same reasoning as for EANs
    }
    for (const [code, { seenAt, reads }] of others) {
      if (now - seenAt < OTHER_VISIBLE_MS) continue;
      others.delete(code);
      if (reads >= 2) changed = true;
    }
    if (changed) emitOthers(onOthers);
  }

  function emitOthers(onOthers) {
    onOthers([...others.values()].filter((o) => o.reads >= 2).map(({ code, format }) => ({ code, format })));
  }

  async function loop(video, mine, { onCode, onOthers }) {
    let candidate = null;
    let candidateAt = 0;
    let frameNo = 0;

    while (mine === session) {
      if (!paused) {
        frameNo += 1;
        const frame = grabFrame(video, frameNo % 2 === 1);
        const [hit] = frame ? await ZXingWASM.readBarcodes(frame, EAN) : [];
        if (mine !== session) return;

        const code = hit?.text || null;
        const now = Date.now();
        if (now - lastSeenAt > FORGET_MS) lastReported = null;

        if (code && code === lastReported) {
          lastSeenAt = now;
        } else if (code && code === candidate && now - candidateAt < CONFIRM_MS && !paused && now >= heldUntil) {
          // Read twice before it counts: a single blurry frame can misread
          // digits and still pass the check digit.
          lastReported = code;
          lastSeenAt = now;
          others.clear();
          emitOthers(onOthers);
          feedback();
          onCode(code);
        }
        // Frames without a hit in between are fine, a different code isn't.
        if (code) { candidate = code; candidateAt = now; }

        // Two frames out of four, as this takes several times as long as
        // looking for an EAN. Skipped right after one: the other codes on that
        // same packet are no longer interesting.
        if (frame && !code && !lastReported && frameNo % 4 >= 2) {
          const hits = await ZXingWASM.readBarcodes(frame, OTHER);
          if (mine !== session) return;
          if (!paused) noteOthers(hits, now, onOthers);
        } else {
          noteOthers([], now, onOthers);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, FRAME_GAP_MS));
    }
  }

  /** You're looking at the shelf, not the screen, so a scan has to be felt or heard. */
  function feedback() {
    // Browsers allow neither until the first tap, which hasn't happened yet
    // when the scanner was opened straight from the home-screen shortcut.
    if (navigator.userActivation?.hasBeenActive === false) return;
    navigator.vibrate?.(60);
    try {
      audio ??= new AudioContext();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 1400;
      gain.gain.value = 0.08;
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.08);
    } catch { /* sound is a nicety */ }
  }

  /** Rejects with a code from i18n's scan.error.* when the camera can't be used. */
  async function start(video, callbacks) {
    stop();
    const mine = session;

    // Absent entirely on plain HTTP, rather than failing when called.
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');

    let opened;
    try {
      [opened] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        }),
        // Settles rather than rejects, so a stream opened alongside a failed
        // download is still ours to close below.
        loadLib().catch(() => {}),
      ]);
    } catch (err) {
      throw new Error(err.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    }

    // Left the scan view while the permission prompt was up.
    if (mine !== session) { opened.getTracks().forEach((track) => track.stop()); return; }

    stream = opened;
    if (!libPromise) { stop(); throw new Error('decoder'); }

    const [track] = stream.getVideoTracks();
    if (track.getCapabilities?.().focusMode?.includes('continuous')) {
      track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    }

    video.srcObject = stream;
    await video.play().catch(() => {});
    loop(video, mine, callbacks).catch((err) => console.error('scanner stopped', err));
  }

  function stop() {
    session += 1;
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    lastReported = null;
    others = new Map();
    paused = false;
    heldUntil = 0;
  }

  function setPaused(value) {
    // Whatever was in view while paused shouldn't fire the moment it resumes.
    if (paused && !value) lastSeenAt = Date.now();
    paused = value;
  }

  /** Ignore new codes for a moment, e.g. while someone is tapping + repeatedly. */
  function hold(ms) { heldUntil = Date.now() + ms; }

  const torchTrack = () => stream?.getVideoTracks()[0];
  const hasTorch = () => !!torchTrack()?.getCapabilities?.().torch;
  const setTorch = (on) => torchTrack()?.applyConstraints({ advanced: [{ torch: on }] });

  return { start, stop, setPaused, hold, hasTorch, setTorch };
})();
