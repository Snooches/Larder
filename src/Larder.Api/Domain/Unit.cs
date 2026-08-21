namespace Larder.Api.Domain;

/// <summary>
/// A unit of measure — "Grams", "Portions", "Jars", whatever the household
/// actually uses. Kept as data rather than a fixed enum so units can be added
/// or tuned from Settings the same way locations and categories can.
/// </summary>
public class Unit
{
    public int Id { get; set; }
    public required string Name { get; set; }

    /// <summary>Short display form, e.g. "g", "pcs", "jars".</summary>
    public required string Abbreviation { get; set; }

    /// <summary>How much one tap of +/- moves. Grams wants 100, pieces want 1.</summary>
    public int StepSize { get; set; } = 1;

    /// <summary>
    /// True for containers that can sit around opened with some content left —
    /// a jar, a bag — as opposed to ones that are always removed whole. When
    /// true, every StockChange.Delta for items using this unit is understood
    /// to count HALVES rather than whole units: a '+' tap adds 2*StepSize
    /// (one whole new unit), a '-' tap removes StepSize (half a unit, i.e.
    /// "opened, roughly used"). This keeps the ledger on pure integers rather
    /// than introducing a decimal column — see ItemEndpoints for the display
    /// side of this.
    /// </summary>
    public bool AllowsPartial { get; set; }

    public List<Item> Items { get; set; } = [];
}
