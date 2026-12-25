namespace Larder.Api.Domain;

/// <summary>
/// A product barcode that has been matched to an item. The code itself is the
/// key, so one barcode always means exactly one item, while an item can have
/// several (the same rice from two brands). Learned as the household scans
/// things rather than looked up anywhere.
/// </summary>
public class Barcode
{
    /// <summary>Always in the form <see cref="Normalise"/> returns.</summary>
    public required string Code { get; set; }

    public int ItemId { get; set; }
    public Item? Item { get; set; }

    /// <summary>
    /// Canonical EAN-8/EAN-13 digits, or null if this isn't a valid product
    /// code. A 12-digit UPC-A is the same number as an EAN-13 with a leading
    /// zero, and scanners report either, so it is stored as the latter.
    /// </summary>
    public static string? Normalise(string? raw)
    {
        var code = raw?.Trim() ?? "";
        if (code.Length == 12) code = "0" + code;
        if (code.Length is not (8 or 13) || !code.All(char.IsAsciiDigit)) return null;

        // Weights run 1,3,1,3,... starting from the check digit on the right.
        var sum = 0;
        for (var i = 0; i < code.Length; i++)
            sum += (code[^(i + 1)] - '0') * (i % 2 == 0 ? 1 : 3);
        return sum % 10 == 0 ? code : null;
    }
}
