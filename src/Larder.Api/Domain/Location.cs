namespace Larder.Api.Domain;

/// <summary>
/// Broad kind of storage. Drives the UI accent colour and default sort order,
/// and is what tells the app "this is a freezer basket" vs "this is a pantry
/// shelf" without hardcoding either. Kept to just the two kinds actually in
/// use — a bigger fixed set (fridge, cellar, ...) read as more categories to
/// puzzle over than useful signal.
/// </summary>
public enum StorageKind
{
    Freezer,
    Pantry,
}

/// <summary>
/// A physical place food is kept — a freezer basket, a pantry shelf. "Under
/// everything" is a legitimate location and the one that hides food the longest.
/// </summary>
public class Location
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public StorageKind Kind { get; set; }

    /// <summary>Controls display order within its kind.</summary>
    public int SortOrder { get; set; }

    /// <summary>
    /// Pre-selected in the Add form. At most one location has this set — the
    /// endpoint that flips it on clears it from every other row, so it's a
    /// plain bool rather than a separate "which id is default" setting.
    /// </summary>
    public bool IsDefault { get; set; }

    public List<Item> Items { get; set; } = [];
}
