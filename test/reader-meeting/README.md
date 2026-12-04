# Public meeting completion integration check

Build `Fixture.csproj` in Release, then run `node check.mjs <dotnet.exe> <CrewLink.Reader.exe>` after publishing the reader.

The fixture is a synthetic managed process with the same public event metadata shape as the installed Nebula build. The reader must report exactly two meeting completions and ignore kill/report/start events. No game is launched, injected, suspended or modified. The tracker regressions in `test/reader-life` cover initial baselines, late/multiple exiles, unknown native phase, unchanged count, and new-game reset.

Installed Nebula metadata inspected: `Nebula.Patches.NebulaExileWrapUp.WrapUpAndSpawn`, `Nebula.Patches.ModPreSpawnInPatch.ModPreSpawnIn`, `Nebula.Game.Statistics.GameStatistics.EventVariation.MeetingEnd`. Completion is recorded after exile/extra-victim synchronization. No role, source/target mask or position field is read.

An actual multiplayer meeting in the user's Nebula version remains necessary for end-to-end confirmation.

Build a second fixture with `-p:DefineConstants=EVENTS_PROPERTY -o <output>` and pass `<output>/Nebula.dll` as the third argument to `check.mjs`. This covers the newer private auto-property backing field `<allEvents>k__BackingField` in addition to the older `allEvents` field. Both must return exactly two meeting completions. The current live Nebula process reproduced the missing-field error before the fix and returned a valid meeting count after it.

MADMATE timing classification uses a test-only probe in `../reader-meeting-probe/Probe.csproj`. Build that project and pass its executable as the probe argument to `check.mjs`. The production reader diagnostic exports only the meeting count; classification counts remain in the test helper. Fixture cases distinguish MADMATE collateral, other source-role collateral, another current death cause, and superseded earlier events.

`node incomplete-check.mjs <dotnet.exe> <test-probe.exe> <fixture Nebula.dll>` verifies missing player metadata, a null player state, and an unavailable source role. Each must retain the public alive state rather than publish a death. Restoring metadata in the same fixture process must classify the MADMATE collateral and continue to withhold it. Run both field and EVENTS_PROPERTY fixtures.

The v1.2.0 parity checks also cover native-dead with Nebula Alive/Revived metadata (classification still pending), an uninitialized metadata-only assembly copy, and two initialized manager copies. Pending or ambiguous data must retain the previous public life state; an uninitialized copy must not prevent reading the one live owner. Resolving the ambiguity or completing the death metadata in the same process must resume classification without prematurely revealing the collateral death.

## Version-independent colour arrays

The colour reader accepts available slots instead of requiring exactly 32. Run `node palette-check.mjs <dotnet.exe> <Probe.dll> <fixture Nebula.dll>` after building `../reader-meeting-probe/Probe.csproj` and this fixture. The fixture may be built with `-p:AssemblyVersion=99.0.0.0` to confirm that a version number alone does not reject the same metadata shape; this is synthetic test metadata, not a verified released Nebula version.

The 10 external-read cases cover 1/16/32/64/256 slots, empty and oversized arrays, mismatched shadow/visor lengths, and a non-finite RGB value. Test-only environment variables set array lengths. The usual fixture defaults remain 32, so the existing meeting/death checks remain unchanged. No game is started or modified.
