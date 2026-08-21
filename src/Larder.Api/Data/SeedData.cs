using Larder.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Larder.Api.Data;

/// <summary>
/// Starting locations and categories, applied through migrations so a fresh
/// database is immediately usable. All of it is editable in the app afterwards.
/// </summary>
public static class SeedData
{
    public static void Apply(ModelBuilder b)
    {
        // Just the two kinds actually in use for now — Fridge/Cellar/Other stay
        // available in the enum and the Settings dropdown for whenever a real
        // location under one of them shows up.
        b.Entity<Location>().HasData(
            new Location { Id = 1, Name = "Korb",     Kind = StorageKind.Freezer, SortOrder = 10 },
            new Location { Id = 2, Name = "Hauptfach", Kind = StorageKind.Freezer, SortOrder = 20 },
            new Location { Id = 3, Name = "Regal 1",   Kind = StorageKind.Pantry,  SortOrder = 100 },
            new Location { Id = 4, Name = "Regal 2",   Kind = StorageKind.Pantry,  SortOrder = 110 },
            new Location { Id = 5, Name = "Regal 3",   Kind = StorageKind.Pantry,  SortOrder = 120 });

        // Colours are picked to stay saturated enough to pop against the warm
        // brown/tan chrome — a lesson from the first cut, where a few earthy
        // tones (dry goods, bread) blended into a background that used to be
        // icy blue. Spread across the hue wheel so no two sit close together.
        b.Entity<Category>().HasData(
            new Category { Id = 1, Name = "Brot & Gebäck",      ColourHex = "#c99a3d" },
            new Category { Id = 2, Name = "Dosen & Gläser",     ColourHex = "#4f8fa0" },
            new Category { Id = 3, Name = "Getreide & Körner",  ColourHex = "#8a9c4a" },
            new Category { Id = 4, Name = "Obst",               ColourHex = "#c1447e" },
            new Category { Id = 5, Name = "Fertige Gerichte",   ColourHex = "#e0812c" },
            new Category { Id = 6, Name = "Gemüse",             ColourHex = "#4f9e52" });

        // Name is the singular container word; Abbreviation is its plural, shown
        // next to the quantity ("3 Dosen"). German plurals aren't a simple
        // suffix, so both forms are stored rather than derived at display time.
        // AllowsPartial defaults true — every one of these is exactly the kind
        // of container that gets opened and used gradually rather than emptied
        // in one go. Uncheck any of them individually in Settings if a specific
        // container should always be all-or-nothing.
        b.Entity<Unit>().HasData(
            new Unit { Id = 1, Name = "Beutel", Abbreviation = "Beutel", StepSize = 1, AllowsPartial = true },
            new Unit { Id = 2, Name = "Dose",   Abbreviation = "Dosen",  StepSize = 1, AllowsPartial = true },
            new Unit { Id = 3, Name = "Glas",   Abbreviation = "Gläser", StepSize = 1, AllowsPartial = true },
            new Unit { Id = 4, Name = "Paket",  Abbreviation = "Pakete", StepSize = 1, AllowsPartial = true },
            new Unit { Id = 5, Name = "Sack",   Abbreviation = "Säcke",  StepSize = 1, AllowsPartial = true });
    }
}
