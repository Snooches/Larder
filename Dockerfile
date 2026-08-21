# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore before copying the rest so dependency layers cache across code edits.
COPY src/Larder.Api/Larder.Api.csproj src/Larder.Api/
RUN dotnet restore src/Larder.Api/Larder.Api.csproj

COPY . .
RUN dotnet publish src/Larder.Api/Larder.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .

# The database lives on a volume, not in the image, so rebuilds never touch it.
ENV Larder__DbPath=/data/larder.db \
    ASPNETCORE_HTTP_PORTS=8080

# `app` is the non-root user shipped with the Microsoft runtime images.
RUN mkdir -p /data && chown app:app /data
USER app
VOLUME ["/data"]

EXPOSE 8080
ENTRYPOINT ["dotnet", "Larder.Api.dll"]
