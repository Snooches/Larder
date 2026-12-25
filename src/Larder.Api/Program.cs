using System.Text.Json.Serialization;
using Larder.Api.Data;
using Larder.Api.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// The database file lives on a mounted volume in Docker so it survives rebuilds.
// Default suits `dotnet run` from the project directory.
var dbPath = builder.Configuration["Larder:DbPath"] ?? "data/larder.db";
Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(dbPath))!);

builder.Services.AddDbContext<LarderDbContext>(o => o.UseSqlite($"Data Source={dbPath}"));

builder.Services.ConfigureHttpJsonOptions(o =>
{
    // Enums as strings: "Portions" instead of 0, so the JSON stays readable in
    // the browser network tab and the frontend never maps magic numbers.
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
});

var app = builder.Build();

// Single-user household app on a trusted LAN — migrate on boot rather than
// making the user shell into the server after every deploy.
using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<LarderDbContext>().Database.Migrate();
}

app.UseDefaultFiles();

// No build step means no hashed/versioned filenames, so browsers have no
// signal that app.js/style.css changed between deploys other than actually
// asking. Without this, phones cache the shell heuristically and can keep
// replaying an old bundle across several redeploys while it silently misses
// every fix pushed since. "no-cache" still allows caching, it just forces a
// conditional revalidation (cheap 304s) on every load instead of trusting it.
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache",
});

app.MapItemEndpoints();
app.MapCatalogEndpoints();
app.MapBarcodeEndpoints();
app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

// Any unmatched non-API path falls back to the SPA shell.
app.MapFallbackToFile("index.html");

app.Run();
