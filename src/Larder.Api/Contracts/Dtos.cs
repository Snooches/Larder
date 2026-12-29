using Larder.Api.Domain;

namespace Larder.Api.Contracts;

public record ItemDto(
    int Id,
    string Name,
    int CategoryId,
    string CategoryName,
    string CategoryColour,
    int LocationId,
    string LocationName,
    StorageKind LocationKind,
    int UnitId,
    string UnitName,
    string UnitAbbreviation,
    int UnitStepSize,
    bool UnitAllowsPartial,
    int Quantity,
    DateOnly AddedOn,
    string? Notes,
    int AgeDays,
    bool IsArchived,
    int RestockAmount,
    bool HasBarcode);

public record ItemDetailDto(ItemDto Item, IReadOnlyList<StockChangeDto> History);

public record StockChangeDto(int Id, int Delta, ChangeKind Kind, DateTime OccurredAt, string? Note);

public record CreateItemRequest(
    string Name,
    int CategoryId,
    int LocationId,
    int UnitId,
    int InitialQuantity,
    DateOnly? AddedOn,
    string? Notes,
    string? Barcode);

/// <summary>
/// All fields optional — only the ones supplied are changed. Quantity is not
/// a stored column (see StockChange), so setting it appends a Correction row
/// bringing the ledger to that exact number rather than writing it directly.
/// </summary>
public record UpdateItemRequest(
    string? Name,
    int? CategoryId,
    int? LocationId,
    int? UnitId,
    DateOnly? AddedOn,
    string? Notes,
    int? Quantity);

public record AdjustStockRequest(int Delta, string? Note);

/// <summary>
/// Adds (or, with a negative delta, removes) from the shopping-list amount.
/// Clamped at zero rather than refused — unlike stock, there is no "invalid"
/// negative request here, going below zero just means "take it off the list".
/// </summary>
public record RestockRequest(int Delta);

// --- Barcodes ------------------------------------------------------------

/// <summary>Item is null when this code hasn't been matched to anything yet.</summary>
public record BarcodeDto(string Code, ItemDto? Item);

public record LinkBarcodeRequest(string Code, int ItemId);

// --- Locations -----------------------------------------------------------

public record LocationDto(int Id, string Name, StorageKind Kind, int SortOrder, int ItemCount, bool IsDefault);

public record CreateLocationRequest(string Name, StorageKind Kind, int SortOrder);

/// <summary>
/// All fields optional — only the ones supplied are changed. Setting
/// IsDefault to true also clears it from every other location server-side,
/// so at most one is ever the default at a time.
/// </summary>
public record UpdateLocationRequest(string? Name, StorageKind? Kind, int? SortOrder, bool? IsDefault);

// --- Categories ------------------------------------------------------------

public record CategoryDto(int Id, string Name, string ColourHex, int ItemCount);

public record CreateCategoryRequest(string Name, string ColourHex);

public record UpdateCategoryRequest(string? Name, string? ColourHex);

// --- Units -----------------------------------------------------------------

public record UnitDto(int Id, string Name, string Abbreviation, int StepSize, bool AllowsPartial, int ItemCount);

public record CreateUnitRequest(string Name, string Abbreviation, int StepSize, bool AllowsPartial);

public record UpdateUnitRequest(string? Name, string? Abbreviation, int? StepSize, bool? AllowsPartial);
