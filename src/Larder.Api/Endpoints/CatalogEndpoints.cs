using Larder.Api.Contracts;
using Larder.Api.Data;
using Larder.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Larder.Api.Endpoints;

/// <summary>
/// Locations, categories and units — the three lookup lists the UI groups by
/// and that Settings lets the household edit. All error responses use short
/// machine codes (e.g. "name_required") rather than English sentences, so the
/// frontend can localize them.
/// </summary>
public static class CatalogEndpoints
{
    public static void MapCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        MapLocations(app);
        MapCategories(app);
        MapUnits(app);
    }

    private static void MapLocations(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/locations");

        g.MapGet("/", async (LarderDbContext db) => await db.Locations
            .OrderBy(l => l.SortOrder).ThenBy(l => l.Name)
            .Select(l => new LocationDto(l.Id, l.Name, l.Kind, l.SortOrder,
                l.Items.Count(i => i.ArchivedAt == null), l.IsDefault))
            .ToListAsync());

        g.MapPost("/", async (CreateLocationRequest req, LarderDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
                return Results.ValidationProblem(Problem("name", "name_required"));

            var name = req.Name.Trim();
            if (await db.Locations.AnyAsync(l => l.Name == name))
                return Results.ValidationProblem(Problem("name", "location_name_exists"));

            var location = new Location { Name = name, Kind = req.Kind, SortOrder = req.SortOrder };
            db.Locations.Add(location);
            await db.SaveChangesAsync();

            return Results.Created($"/api/locations/{location.Id}",
                new LocationDto(location.Id, location.Name, location.Kind, location.SortOrder, 0, false));
        });

        g.MapPatch("/{id:int}", async (int id, UpdateLocationRequest req, LarderDbContext db) =>
        {
            var location = await db.Locations.FindAsync(id);
            if (location is null) return Results.NotFound();

            if (req.Name is not null)
            {
                if (string.IsNullOrWhiteSpace(req.Name))
                    return Results.ValidationProblem(Problem("name", "name_required"));

                var name = req.Name.Trim();
                if (await db.Locations.AnyAsync(l => l.Id != id && l.Name == name))
                    return Results.ValidationProblem(Problem("name", "location_name_exists"));
                location.Name = name;
            }

            if (req.Kind is StorageKind kind) location.Kind = kind;
            if (req.SortOrder is int sort) location.SortOrder = sort;

            if (req.IsDefault is bool isDefault)
            {
                // At most one default at a time — flipping this one on is what
                // turns every other location's flag off, rather than a
                // separate "which id is default" setting to keep in sync.
                if (isDefault)
                    await db.Locations.Where(l => l.Id != id).ExecuteUpdateAsync(s => s.SetProperty(l => l.IsDefault, false));
                location.IsDefault = isDefault;
            }

            await db.SaveChangesAsync();
            return Results.Ok(new LocationDto(location.Id, location.Name, location.Kind, location.SortOrder,
                await db.Items.CountAsync(i => i.LocationId == id && i.ArchivedAt == null), location.IsDefault));
        });

        g.MapDelete("/{id:int}", async (int id, LarderDbContext db) =>
        {
            var location = await db.Locations.FindAsync(id);
            if (location is null) return Results.NotFound();

            // Restrict delete behaviour would throw at the database level; catching
            // it here gives the UI something it can actually show the user.
            if (await db.Items.AnyAsync(i => i.LocationId == id))
                return Results.ValidationProblem(Problem("id", "location_has_items"));

            db.Locations.Remove(location);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    private static void MapCategories(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/categories");

        g.MapGet("/", async (LarderDbContext db) => await db.Categories
            .OrderBy(c => c.Name)
            .Select(c => new CategoryDto(c.Id, c.Name, c.ColourHex,
                c.Items.Count(i => i.ArchivedAt == null)))
            .ToListAsync());

        g.MapPost("/", async (CreateCategoryRequest req, LarderDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
                return Results.ValidationProblem(Problem("name", "name_required"));

            var name = req.Name.Trim();
            if (await db.Categories.AnyAsync(c => c.Name == name))
                return Results.ValidationProblem(Problem("name", "category_name_exists"));

            var category = new Category { Name = name, ColourHex = req.ColourHex };
            db.Categories.Add(category);
            await db.SaveChangesAsync();

            return Results.Created($"/api/categories/{category.Id}",
                new CategoryDto(category.Id, category.Name, category.ColourHex, 0));
        });

        g.MapPatch("/{id:int}", async (int id, UpdateCategoryRequest req, LarderDbContext db) =>
        {
            var category = await db.Categories.FindAsync(id);
            if (category is null) return Results.NotFound();

            if (req.Name is not null)
            {
                if (string.IsNullOrWhiteSpace(req.Name))
                    return Results.ValidationProblem(Problem("name", "name_required"));

                var name = req.Name.Trim();
                if (await db.Categories.AnyAsync(c => c.Id != id && c.Name == name))
                    return Results.ValidationProblem(Problem("name", "category_name_exists"));
                category.Name = name;
            }

            if (req.ColourHex is not null) category.ColourHex = req.ColourHex;

            await db.SaveChangesAsync();
            return Results.Ok(new CategoryDto(category.Id, category.Name, category.ColourHex,
                await db.Items.CountAsync(i => i.CategoryId == id && i.ArchivedAt == null)));
        });

        g.MapDelete("/{id:int}", async (int id, LarderDbContext db) =>
        {
            var category = await db.Categories.FindAsync(id);
            if (category is null) return Results.NotFound();

            if (await db.Items.AnyAsync(i => i.CategoryId == id))
                return Results.ValidationProblem(Problem("id", "category_has_items"));

            db.Categories.Remove(category);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    private static void MapUnits(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/units");

        g.MapGet("/", async (LarderDbContext db) => await db.Units
            .OrderBy(u => u.Name)
            .Select(u => new UnitDto(u.Id, u.Name, u.Abbreviation, u.StepSize, u.AllowsPartial,
                u.Items.Count(i => i.ArchivedAt == null)))
            .ToListAsync());

        g.MapPost("/", async (CreateUnitRequest req, LarderDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
                return Results.ValidationProblem(Problem("name", "name_required"));
            if (req.StepSize < 1)
                return Results.ValidationProblem(Problem("stepSize", "step_size_invalid"));

            var name = req.Name.Trim();
            if (await db.Units.AnyAsync(u => u.Name == name))
                return Results.ValidationProblem(Problem("name", "unit_name_exists"));

            var unit = new Unit
            {
                Name = name,
                Abbreviation = req.Abbreviation.Trim(),
                StepSize = req.StepSize,
                AllowsPartial = req.AllowsPartial,
            };
            db.Units.Add(unit);
            await db.SaveChangesAsync();

            return Results.Created($"/api/units/{unit.Id}",
                new UnitDto(unit.Id, unit.Name, unit.Abbreviation, unit.StepSize, unit.AllowsPartial, 0));
        });

        g.MapPatch("/{id:int}", async (int id, UpdateUnitRequest req, LarderDbContext db) =>
        {
            var unit = await db.Units.FindAsync(id);
            if (unit is null) return Results.NotFound();

            if (req.Name is not null)
            {
                if (string.IsNullOrWhiteSpace(req.Name))
                    return Results.ValidationProblem(Problem("name", "name_required"));

                var name = req.Name.Trim();
                if (await db.Units.AnyAsync(u => u.Id != id && u.Name == name))
                    return Results.ValidationProblem(Problem("name", "unit_name_exists"));
                unit.Name = name;
            }

            if (req.Abbreviation is not null)
            {
                if (string.IsNullOrWhiteSpace(req.Abbreviation))
                    return Results.ValidationProblem(Problem("abbreviation", "name_required"));
                unit.Abbreviation = req.Abbreviation.Trim();
            }

            if (req.StepSize is int step)
            {
                if (step < 1) return Results.ValidationProblem(Problem("stepSize", "step_size_invalid"));
                unit.StepSize = step;
            }

            if (req.AllowsPartial is bool allowsPartial && allowsPartial != unit.AllowsPartial)
            {
                // Flipping this changes what every existing StockChange for items on
                // this unit means (halves vs. whole units). Rather than block the
                // change, recalculate: append one Correction row per affected item
                // — including archived ones, so their stored quantity stays correct
                // too — that brings its running total to the right number under the
                // new scale. History is never rewritten, only added to.
                var items = await db.Items.Include(i => i.Changes)
                    .Where(i => i.UnitId == id)
                    .ToListAsync();

                var now = DateTime.Now;
                foreach (var item in items)
                {
                    var current = item.Changes.Sum(c => c.Delta);
                    // false -> true: N whole units becomes N*2 halves, exactly.
                    // true -> false: halves collapse to whole units, rounded down
                    // — an opened container's leftover half is simply dropped.
                    var target = allowsPartial ? current * 2 : current / 2;
                    var delta = target - current;
                    if (delta != 0)
                    {
                        db.StockChanges.Add(new StockChange
                        {
                            ItemId = item.Id,
                            Delta = delta,
                            Kind = ChangeKind.Correction,
                            OccurredAt = now,
                        });
                    }
                }

                unit.AllowsPartial = allowsPartial;
            }

            await db.SaveChangesAsync();
            return Results.Ok(new UnitDto(unit.Id, unit.Name, unit.Abbreviation, unit.StepSize, unit.AllowsPartial,
                await db.Items.CountAsync(i => i.UnitId == id && i.ArchivedAt == null)));
        });

        g.MapDelete("/{id:int}", async (int id, LarderDbContext db) =>
        {
            var unit = await db.Units.FindAsync(id);
            if (unit is null) return Results.NotFound();

            if (await db.Items.AnyAsync(i => i.UnitId == id))
                return Results.ValidationProblem(Problem("id", "unit_has_items"));

            db.Units.Remove(unit);
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    private static Dictionary<string, string[]> Problem(string field, string code) =>
        new() { [field] = [code] };
}
