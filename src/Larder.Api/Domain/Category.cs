namespace Larder.Api.Domain;

/// <summary>Food category — groups items and colours their chip in the UI.</summary>
public class Category
{
    public int Id { get; set; }
    public required string Name { get; set; }

    /// <summary>Hex colour used for the chip in the UI, e.g. "#c0392b".</summary>
    public required string ColourHex { get; set; }

    public List<Item> Items { get; set; } = [];
}
