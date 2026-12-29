using Larder.Api.Contracts;
using Larder.Api.Data;
using Larder.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Larder.Api.Endpoints;

public static class BarcodeEndpoints
{
    public static void MapBarcodeEndpoints(this IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/barcodes");

        // The code travels in the query or body, never in the path: codes other
        // than EANs can contain slashes, which don't survive as a path segment.

        // A code nobody has matched yet is an ordinary answer (item: null), not
        // a 404: it's what happens the first time any product is scanned.
        // Archived items are returned too, so the client can offer them back.
        g.MapGet("/", async (string code, LarderDbContext db) =>
        {
            if (Barcode.Normalise(code) is not string normalised) return Invalid();

            var itemId = await db.Barcodes.Where(b => b.Code == normalised)
                .Select(b => (int?)b.ItemId).FirstOrDefaultAsync();
            return Results.Ok(await ToDtoAsync(db, normalised, itemId));
        });

        // PUT, because matching a code that already belongs to another item
        // moves it — that is how a wrong match gets corrected.
        g.MapPut("/", async (LinkBarcodeRequest req, LarderDbContext db) =>
        {
            if (Barcode.Normalise(req.Code) is not string normalised) return Invalid();
            if (!await db.Items.AnyAsync(i => i.Id == req.ItemId)) return Results.NotFound();

            var existing = await db.Barcodes.FindAsync(normalised);
            if (existing is null) db.Barcodes.Add(new Barcode { Code = normalised, ItemId = req.ItemId });
            else existing.ItemId = req.ItemId;

            await db.SaveChangesAsync();
            return Results.Ok(await ToDtoAsync(db, normalised, req.ItemId));
        });
    }

    private static async Task<BarcodeDto> ToDtoAsync(LarderDbContext db, string code, int? itemId) =>
        new(code, itemId is null
            ? null
            : (await ItemEndpoints.LoadAsync(db, includeArchived: true)).First(i => i.Id == itemId));

    private static IResult Invalid() =>
        Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = ["barcode_invalid"] });
}
