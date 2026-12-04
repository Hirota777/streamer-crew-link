# SNR palette version independence

Run with the local .NET 10 SDK:

```text
python test/reader-snr-versions/check.py <path-to-dotnet.exe> [path-to-SuperNewRoles.dll]
```

The check builds the production SnrPalette.cs unchanged and embeds a small colour resource in synthetic SuperNewRoles assemblies with different version numbers (3.3.0.0, 3.3.0.3, 4.0.0.0 and 99.7.12.34). The latter versions are test metadata, not claims that these SNR releases exist or have been verified.

It also rejects another assembly name, a missing resource, malformed channels/alpha, duplicate IDs, invalid UTF-8, empty/oversized resources and corrupted/oversized DLLs. A module-initializer marker verifies that the reader never loads or executes the tested mod code. The optional real DLL is opened read-only; no game files are changed.

Output and reports go into a unique build/qa/snr-colour-versions-* directory. These tests and generated files are excluded from the application package.
