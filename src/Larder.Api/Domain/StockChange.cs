namespace Larder.Api.Domain;

public enum ChangeKind
{
    /// <summary>Food went in.</summary>
    Added,

    /// <summary>Food came out, presumably to be eaten.</summary>
    Removed,

    /// <summary>A recount that does not reflect food actually moving.</summary>
    Correction,
}

/// <summary>
/// One movement of stock. The append-only log of these rows IS the inventory —
/// current quantity is their sum. This gives history, consumption rates and a
/// trivially correct undo for free, which matters when the data entry happens
/// one-handed in a cold cellar.
/// </summary>
public class StockChange
{
    public int Id { get; set; }

    public int ItemId { get; set; }
    public Item? Item { get; set; }

    /// <summary>Signed, in the item's unit. Negative means taken out.</summary>
    public int Delta { get; set; }

    public ChangeKind Kind { get; set; }

    // DateTime, not DateTimeOffset: SQLite cannot ORDER BY a DateTimeOffset at
    // all, and this column is sorted on every history read. Stored in server
    // local time, which is also the phone's time — same house, same zone.
    public DateTime OccurredAt { get; set; }

    public string? Note { get; set; }
}
