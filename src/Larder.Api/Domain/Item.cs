namespace Larder.Api.Domain;

/// <summary>
/// A distinct thing in the pantry or freezer. The current quantity is deliberately
/// NOT stored here — it is the sum of the item's <see cref="StockChange"/> rows.
/// Every unit's step is integer-based on purpose: SQLite has no real decimal type,
/// and summing TEXT-stored decimals is a well-known way to get wrong totals.
/// </summary>
public class Item
{
    public int Id { get; set; }
    public required string Name { get; set; }

    public int CategoryId { get; set; }
    public Category? Category { get; set; }

    public int LocationId { get; set; }
    public Location? Location { get; set; }

    public int UnitId { get; set; }
    public Unit? Unit { get; set; }

    /// <summary>When this was stocked. Shown as a relative age on every row.</summary>
    public DateOnly AddedOn { get; set; }

    public string? Notes { get; set; }

    /// <summary>
    /// How many to buy next shopping trip. Zero means "not on the list" —
    /// there is no separate on/off flag, tapping the shopping-list button
    /// just increments this, and it falling back to zero is what drops the
    /// item off the list again.
    /// </summary>
    public int RestockAmount { get; set; }

    // See StockChange.OccurredAt for why these are DateTime and not DateTimeOffset.
    public DateTime CreatedAt { get; set; }

    /// <summary>
    /// Set when an item is retired. Archiving rather than deleting keeps the
    /// consumption history intact — useful for "how fast do we get through this".
    /// </summary>
    public DateTime? ArchivedAt { get; set; }

    public List<StockChange> Changes { get; set; } = [];
    public List<Barcode> Barcodes { get; set; } = [];
}
