# AKILI ARENA — racing quality pass (offline candidate)

Base: `35e7d348c74251f59f6d1a19b5677caae1765579` (RC4).
Developer references: [Asphalt Legends](https://asphaltlegends.com/), [GRID Autosport Android controls](https://www.feralinteractive.com/en/faqs/gridautosport/1.6/android/), [Rush Rally 3](https://www.brownmonster.co.uk/rushrally3/). These describe publisher features; this is not a physical-device head-to-head benchmark. Do not copy their intellectual property or imply equivalent production quality.

| Area | RC4 source gap | Offline candidate | Still needs evidence |
|---|---|---|---|
| Handling | Automatic progress, symbol selection and boost/brake | Manual / auto throttle, held steering, brake, acceleration, corner load, off-road and car-contact response, earned nitro, 9 spatial decision gates | Two-thumb Android response/latency, balancing, human fun; not a rigidbody simulator |
| Environment | Straight road, generic primitive scenery, imported original car shell with primitive wheels | Two distinct curved 840 m circuits, different lighting and scenery, continuous road mesh, lane gantries, original shell and stylized scenery | Actual device rendering; improve asset/material fidelity, surfaces, environment and car animation after visual review |
| Camera and feedback | Distant fixed style, generic text HUD | Chase / wide camera, speed-sensitive FOV, speed, position, distance, target, nitro, contact, original engine and nitro sound effects (no music) | Actual Android UI at multiple screen sizes, safe-area, audible effects and camera clips |
| Replayability | Difficulty modes with basic replay | Two circuits, four difficulty levels, repeatable seeded course, local best time (no account or coins), replay | More varied courses, vehicle selection, career progression, real online matchmaking |
| Performance | No measured mobile rendering | Continuous road strip, eligible static meshes batched, 30 FPS target/no shadows or 60 FPS target/shadows in offline race | Profile real midrange/low-end Android; frame times, draw calls, heat, memory; FPS target is not result |
| Competition | Existing authoritative online racing unchanged | No server change; practice never changes online coins/LP | Design and test server-authoritative continuous steering, anti-cheat, real latency and reconnect before online rollout |

## Run portable model checks (no Unity installation or cloud services)
`dotnet run --project qa/racing/RacingChecks.csproj --configuration Release`
Checks use actual C# model and practice session; only unrelated Unity Resources reference stubbed. Unity UI/rendering/audio not exercised. The Unity build pre-export check remains in place for all practice modes. No backend/schema/payment, package ID, or production deployment change.

## Device gates before release
- Compile exact candidate in installed Unity 6 LTS and confirm pre-build checks; produce one authorized QA Android build only when cost/slot known. Do not label it a release or installability-tested until it is used on a phone.
- Signed out, airplane mode: practice > Speed Racing > each circuit > mode selection > finish a race > results > replay. Confirm gate feedback, correct/missed penalties, earned boost, brake, two-thumb simultaneous touch and release/cancel/focus loss. Test both languages and landscape safe areas with cutout.
- Profile representative low/mid Android in 30 and 60 FPS target modes; record actual frames, stutter and heat. Test 30 minutes plus interruption/resume. Check rendered car/road materials, HUD, audio and camera clipping; ask the owner to rate actual playability. Fix before any release.
- Confirm unchanged online path and Boxing/Sprint; no coins/LP changed by practice, checkout disabled. Competitive upgrade requires an explicit server-authoritative design, testing with real players and separate deployment approval.
