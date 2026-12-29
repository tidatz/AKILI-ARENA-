// Only the protocol's unrelated resource lookup is stubbed. No physics/logic is mocked.
namespace UnityEngine {
    public class TextAsset { public string text; }
    public static class Resources { public static T Load<T>(string path) where T:class=>null; }
}
