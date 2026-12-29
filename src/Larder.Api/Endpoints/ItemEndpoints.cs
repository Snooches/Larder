using System.Globalization;
using Larder.Api.Contracts;
using Larder.Api.Data;
using Larder.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Larder.Api.Endpoints;

public static class ItemEndpoints
{
    public static void MapItemEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/items");

        // --- Reading -------------------------------------------------------

        g.MapGet("/", async (LarderDbContext db, bool includeEmpty = false, bool includeArchived = false) =>
        {
            var items = await LoadAsync(db, includeArchived);
            if (!includeEmpty) items = [.. items.Where(i => i.Quantity != 0)];
            return Results.Ok(items);
        });

        g.MapGet("/{id:int}", async (int id, LarderDbContext db) =>
        {
            var item = (await LoadAsync(db, includeArchived: true)).FirstOrDefault(i => i.Id == id);
            if (item is null) return Results.NotFound();

            var history = await db.StockChanges
                .Where(c => c.ItemId == id)
                .OrderByDescending(c => c.OccurredAt).ThenByDescending(c => c.Id)
                .Select(c => new StockChangeDto(c.Id, c.Delta, c.Kind, c.OccurredAt, c.Note))
                .ToListAsync();

            return Results.Ok(new ItemDetailDto(item, history));
        });

        // --- Writing -------------------------------------------------------

        g.MapPost("/", async (CreateItemRequest req, LarderDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
                return Results.ValidationProblem(Problem("name", "name_required"));
            if (req.InitialQuantity < 0)
                return Results.ValidationProblem(Problem("initialQuantity", "quantity_negative"));
            if (!await db.Categories.AnyAsync(c => c.Id == req.CategoryId))
                return Results.ValidationProblem(Problem("categoryId", "category_unknown"));
            if (!await db.Locations.AnyAsync(l => l.Id == req.LocationId))
                return Results.ValidationProblem(Problem("locationId", "location_unknown"));
            if (!await db.Units.AnyAsync(u => u.Id == req.UnitId))
                return Results.ValidationProblem(Problem("unitId", "unit_unknown"));

            var barcode = Barcode.Normalise(req.Barcode);
            if (req.Barcode is not null && barcode is null)
                return Results.ValidationProblem(Problem("barcode", "barcode_invalid"));

            var now = DateTime.Now;
            var item = new Item
            {
                Name = req.Name.Trim(),
                CategoryId = req.CategoryId,
                LocationId = req.LocationId,
                UnitId = req.UnitId,
                AddedOn = req.AddedOn ?? Today(),
                Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim(),
                CreatedAt = now,
            };

            // The opening balance is just the first entry in the log, so an item
            // created with 6 portions reads identically to one stocked up later.
            // No note: it's app-generated text, and stamping it in English would
            // read oddly under a German locale since stored history isn't translated.
            if (req.InitialQuantity > 0)
            {
                item.Changes.Add(new StockChange
                {
                    Delta = req.InitialQuantity,
                    Kind = ChangeKind.Added,
                    OccurredAt = now,
                });
            }

            db.Items.Add(item);

            // Saved together with the item, so a scanned product never ends up
            // created but unmatched. Moves the code if another item had it.
            if (barcode is not null)
            {
                var existing = await db.Barcodes.FindAsync(barcode);
                if (existing is null) item.Barcodes.Add(new Barcode { Code = barcode });
                else existing.Item = item;
            }

            await db.SaveChangesAsync();

            var created = (await LoadAsync(db, includeArchived: true)).First(i => i.Id == item.Id);
            return Results.Created($"/api/items/{item.Id}", created);
        });

        g.MapPatch("/{id:int}", async (int id, UpdateItemRequest req, LarderDbContext db) =>
        {
            var item = await db.Items.Include(i => i.Changes).FirstOrDefaultAsync(i => i.Id == id);
            if (item is null) return Results.NotFound();

            if (req.Name is not null)
            {
                if (string.IsNullOrWhiteSpace(req.Name))
                    return Results.ValidationProblem(Problem("name", "name_required"));
                item.Name = req.Name.Trim();
            }

            if (req.CategoryId is int cat)
            {
                if (!await db.Categories.AnyAsync(c => c.Id == cat))
                    return Results.ValidationProblem(Problem("categoryId", "category_unknown"));
                item.CategoryId = cat;
            }

            if (req.LocationId is int location)
            {
                if (!await db.Locations.AnyAsync(l => l.Id == location))
                    return Results.ValidationProblem(Problem("locationId", "location_unknown"));
                item.LocationId = location;
            }

            if (req.UnitId is int unit)
            {
                if (!await db.Units.AnyAsync(u => u.Id == unit))
                    return Results.ValidationProblem(Problem("unitId", "unit_unknown"));
                item.UnitId = unit;
            }

            if (req.AddedOn is DateOnly added) item.AddedOn = added;
            if (req.Notes is not null) item.Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim();

            if (req.Quantity is int quantity)
            {
                if (quantity < 0)
                    return Results.ValidationProblem(Problem("quantity", "quantity_negative"));

                // Not a stored column — correct the ledger to land on this
                // total instead, the same append-only pattern used elsewhere
                // (e.g. the AllowsPartial recalculation).
                var current = item.Changes.Sum(c => c.Delta);
                var delta = quantity - current;
                if (delta != 0)
                {
                    db.StockChanges.Add(new StockChange
                    {
                        ItemId = id,
                        Delta = delta,
                        Kind = ChangeKind.Correction,
                        OccurredAt = DateTime.Now,
                    });
                }
            }

            await db.SaveChangesAsync();
            return Results.Ok((await LoadAsync(db, includeArchived: true)).First(i => i.Id == id));
        });

        // The main interaction: standing in front of the shelf, tapping minus.
        g.MapPost("/{id:int}/stock", async (int id, AdjustStockRequest req, LarderDbContext db) =>
        {
            if (req.Delta == 0)
                return Results.ValidationProblem(Problem("delta", "delta_zero"));

            var item = await db.Items.Include(i => i.Changes).Include(i => i.Unit)
                .FirstOrDefaultAsync(i => i.Id == id);
            if (item is null) return Results.NotFound();

            // Refuse to go negative rather than silently clamping — a negative
            // total almost always means a miscount worth noticing on the spot.
            var current = item.Changes.Sum(c => c.Delta);
            if (current + req.Delta < 0)
            {
                // The ledger counts halves for partial-allowing units, but the
                // error message should match what the UI shows everywhere else
                // (real units, not raw halves) — otherwise "only 6 left" reads
                // as nonsense next to a screen that just said "3 Gläser".
                var allowsPartial = item.Unit!.AllowsPartial;
                return Results.ValidationProblem(Problem("delta",
                    $"delta_exceeds:{FormatReal(current, allowsPartial)}:{FormatReal(Math.Abs(req.Delta), allowsPartial)}"));
            }

            db.StockChanges.Add(new StockChange
            {
                ItemId = id,
                Delta = req.Delta,
                Kind = req.Delta > 0 ? ChangeKind.Added : ChangeKind.Removed,
                OccurredAt = DateTime.Now,
                Note = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim(),
            });

            await db.SaveChangesAsync();
            return Results.Ok((await LoadAsync(db, includeArchived: true)).First(i => i.Id == id));
        });

        // Undo for the last movement — the fat-finger escape hatch.
        g.MapDelete("/{id:int}/stock/latest", async (int id, LarderDbContext db) =>
        {
            var latest = await db.StockChanges
                .Where(c => c.ItemId == id)
                .OrderByDescending(c => c.OccurredAt).ThenByDescending(c => c.Id)
                .FirstOrDefaultAsync();

            if (latest is null) return Results.NotFound();

            db.StockChanges.Remove(latest);
            await db.SaveChangesAsync();
            return Results.Ok((await LoadAsync(db, includeArchived: true)).First(i => i.Id == id));
        });

        // The shopping-list "+ cart" tap: additive rather than a set, so two
        // taps from two different views (or a slow connection retried) never
        // clobbers a value someone already bumped — same reasoning as the
        // stock delta endpoint above.
        g.MapPost("/{id:int}/restock", async (int id, RestockRequest req, LarderDbContext db) =>
        {
            var item = await db.Items.FindAsync(id);
            if (item is null) return Results.NotFound();

            item.RestockAmount = Math.Max(0, item.RestockAmount + req.Delta);
            await db.SaveChangesAsync();
            return Results.Ok((await LoadAsync(db, includeArchived: true)).First(i => i.Id == id));
        });

        // "I'm heading to the store" — zeroes every item's amount in one
        // round trip rather than one request per item on what might be a
        // flaky phone connection.
        g.MapPost("/shopping-list/clear", async (LarderDbContext db) =>
        {
            await db.Items.Where(i => i.RestockAmount > 0).ExecuteUpdateAsync(s => s.SetProperty(i => i.RestockAmount, 0));
            return Results.NoContent();
        });

        // Scanning something that ran out and was archived brings it back with
        // its history, rather than starting a duplicate.
        g.MapPost("/{id:int}/restore", async (int id, LarderDbContext db) =>
        {
            var item = await db.Items.FindAsync(id);
            if (item is null) return Results.NotFound();

            item.ArchivedAt = null;
            await db.SaveChangesAsync();
            return Results.Ok((await LoadAsync(db, includeArchived: true)).First(i => i.Id == id));
        });

        // Archive by default; ?purge=true really deletes, history and all.
        g.MapDelete("/{id:int}", async (int id, LarderDbContext db, bool purge = false) =>
        {
            var item = await db.Items.FindAsync(id);
            if (item is null) return Results.NotFound();

            if (purge) db.Items.Remove(item);
            else item.ArchivedAt = DateTime.Now;

            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    /// <summary>
    /// Single projection used by every read path, so quantity is computed exactly
    /// one way. The sum happens in SQL; everything else is a straight column read.
    /// </summary>
    internal static async Task<List<ItemDto>> LoadAsync(LarderDbContext db, bool includeArchived)
    {
        var rows = await db.Items
            .Where(i => includeArchived || i.ArchivedAt == null)
            .OrderBy(i => i.Location!.SortOrder).ThenBy(i => i.Name)
            .Select(i => new
            {
                i.Id,
                i.Name,
                i.CategoryId,
                CategoryName = i.Category!.Name,
                CategoryColour = i.Category.ColourHex,
                i.LocationId,
                LocationName = i.Location!.Name,
                LocationKind = i.Location.Kind,
                i.UnitId,
                UnitName = i.Unit!.Name,
                UnitAbbreviation = i.Unit.Abbreviation,
                UnitStepSize = i.Unit.StepSize,
                UnitAllowsPartial = i.Unit.AllowsPartial,
                i.AddedOn,
                i.Notes,
                i.ArchivedAt,
                i.RestockAmount,
                HasBarcode = i.Barcodes.Any(),
                // Cast to int? so an item with no movements yet sums to NULL -> 0
                // instead of throwing on the empty aggregate.
                Quantity = i.Changes.Sum(c => (int?)c.Delta) ?? 0,
            })
            .ToListAsync();

        var today = Today();
        return [.. rows.Select(r => new ItemDto(
            r.Id, r.Name, r.CategoryId, r.CategoryName, r.CategoryColour,
            r.LocationId, r.LocationName, r.LocationKind,
            r.UnitId, r.UnitName, r.UnitAbbreviation, r.UnitStepSize, r.UnitAllowsPartial,
            r.Quantity, r.AddedOn, r.Notes,
            AgeDays: today.DayNumber - r.AddedOn.DayNumber,
            IsArchived: r.ArchivedAt is not null,
            r.RestockAmount,
            r.HasBarcode))];
    }

    private static DateOnly Today() => DateOnly.FromDateTime(DateTime.Now);

    /// <summary>Ledger value -> the number the UI actually shows ("2.5", not "5" halves).</summary>
    private static string FormatReal(int ledgerValue, bool allowsPartial)
    {
        if (!allowsPartial) return ledgerValue.ToString(CultureInfo.InvariantCulture);
        return ledgerValue % 2 == 0
            ? (ledgerValue / 2).ToString(CultureInfo.InvariantCulture)
            : (ledgerValue / 2.0).ToString("0.#", CultureInfo.InvariantCulture);
    }

    private static Dictionary<string, string[]> Problem(string field, string code) =>
        new() { [field] = [code] };
}
