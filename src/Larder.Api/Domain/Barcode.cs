namespace Larder.Api.Domain;

/// <summary>
/// A code found on a product's packaging that has been matched to an item. The
/// code itself is the key, so one code always means exactly one item, while an
/// item can have several (the same rice from two brands). Usually an EAN, but
/// anything scannable can be used: wholesale cartons and imports often carry
/// no EAN at all. Learned as the household scans things, never looked up.
/// </summary>
public class Barcode
{
    /// <summary>Generous for any 1D code; mostly there to stop a QR code full of text.</summary>
    public const int MaxLength = 255;

    /// <summary>Always in the form <see cref="Normalise"/> returns.</summary>
    public required string Code { get; set; }

    public int ItemId { get; set; }
    public Item? Item { get; set; }

    /// <summary>
    /// The one spelling a code is stored under, or null if it can't be used.
    /// The same product number is written as 12 digits (UPC-A), 13 (EAN) or 14
    /// (GTIN on cartons), padded with leading zeros, so those all become the
    /// 13-digit form. Anything that isn't a valid product number is kept as is.
    /// </summary>
    public static string? Normalise(string? raw)
    {
        var code = raw?.Trim() ?? "";
        if (code.Length is 0 or > MaxLength) return null;
        if (!HasValidCheckDigit(code)) return code;

        return code.Length switch
        {
            12 => "0" + code,
            // A non-zero first digit marks a carton, which is a different
            // product number from the single pack's and has to stay distinct.
            14 when code[0] == '0' => code[1..],
            _ => code,
        };
    }

    private static bool HasValidCheckDigit(string code)
    {
        if (code.Length is not (8 or 12 or 13 or 14) || !code.All(char.IsAsciiDigit)) return false;

        // Weights run 1,3,1,3,... starting from the check digit on the right.
        var sum = 0;
        for (var i = 0; i < code.Length; i++)
            sum += (code[^(i + 1)] - '0') * (i % 2 == 0 ? 1 : 3);
        return sum % 10 == 0;
    }
}
