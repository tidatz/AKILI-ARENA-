using System;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace AkiliArena.Editor {
    public static class ArenaBuild {
        const string ScenePath="Assets/Scenes/Arena.unity";
        [InitializeOnLoadMethod] static void Initialize(){EditorApplication.delayCall+=Configure;}
        [MenuItem("AKILI ARENA/Configure Project")]
        public static void Configure(){
            Directory.CreateDirectory("Assets/Scenes");Directory.CreateDirectory("Assets/Resources");
            if(!File.Exists(ScenePath)){
                var old=EditorSceneManager.GetActiveScene();
                var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Additive);
                EditorSceneManager.SaveScene(scene,ScenePath);
                EditorSceneManager.CloseScene(scene,true);
                if(old.IsValid()&&old.isLoaded)EditorSceneManager.SetActiveScene(old);
            }
            EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(ScenePath,true)};
            PlayerSettings.companyName="TIDA Academy";PlayerSettings.productName="AKILI ARENA";
            bool release=Environment.GetEnvironmentVariable("ARENA_RELEASE")=="1";
            PlayerSettings.bundleVersion=release?"1.0.0-rc.1":"1.0.0-alpha.5";PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
            PlayerSettings.allowedAutorotateToPortrait=false;PlayerSettings.allowedAutorotateToPortraitUpsideDown=false;
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android,"com.tidaacademy.akiliarena");
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.iOS,"com.tidaacademy.akiliarena");
            PlayerSettings.Android.bundleVersionCode=5;PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
            PlayerSettings.insecureHttpOption=InsecureHttpOption.NotAllowed;
            string endpoint=Environment.GetEnvironmentVariable("ARENA_API_URL");
            if(string.IsNullOrWhiteSpace(endpoint)&&Environment.GetEnvironmentVariable("ARENA_RELEASE")!="1")
                endpoint="https://akili-arena-production.up.railway.app";
            if(!string.IsNullOrWhiteSpace(endpoint)){
                if(!Uri.TryCreate(endpoint,UriKind.Absolute,out Uri u)||u.Scheme!="https"||u.AbsolutePath!="/"||!string.IsNullOrEmpty(u.UserInfo)||!string.IsNullOrEmpty(u.Query)||!string.IsNullOrEmpty(u.Fragment))throw new Exception("Server URL must be an HTTPS origin.");
                var target="Assets/Resources/ArenaEndpoint.txt";
                if(!File.Exists(target)||File.ReadAllText(target)!=endpoint){File.WriteAllText(target,endpoint);AssetDatabase.ImportAsset(target);}
            }
            else if(File.Exists("Assets/Resources/ArenaEndpoint.txt")){AssetDatabase.DeleteAsset("Assets/Resources/ArenaEndpoint.txt");}
            if(release&&endpoint!="https://akili-arena-production.up.railway.app")throw new Exception("Set ARENA_API_URL to the approved production origin.");
            var material=AssetDatabase.LoadAssetAtPath<Material>("Assets/Resources/ArenaMaterial.mat");
            if(material==null){var shader=Shader.Find("Standard");if(shader!=null)AssetDatabase.CreateAsset(new Material(shader),"Assets/Resources/ArenaMaterial.mat");}
            var icon=AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Brand/arena-logo.png");
            if(icon!=null){var sizes=PlayerSettings.GetIconSizesForTargetGroup(BuildTargetGroup.Android);if(sizes.Length>0){var icons=new Texture2D[sizes.Length];for(int i=0;i<icons.Length;i++)icons[i]=icon;PlayerSettings.SetIconsForTargetGroup(BuildTargetGroup.Android,icons);}}
            AssetDatabase.SaveAssets();
        }
        // Unity Build Automation pre-export method. It never embeds secrets.
        public static void PreExport(){
            Configure();
            if(Environment.GetEnvironmentVariable("ARENA_RELEASE")=="1"){
                EditorUserBuildSettings.development=false;
                EditorUserBuildSettings.allowDebugging=false;
                EditorUserBuildSettings.connectProfiler=false;
            }
        }
        public static void AndroidBuild(){
            Configure();Directory.CreateDirectory("Builds");
            var report=BuildPipeline.BuildPlayer(new[]{ScenePath},"Builds/AKILI-ARENA.apk",BuildTarget.Android,BuildOptions.None);
            if(report.summary.result!=BuildResult.Succeeded)throw new Exception("Android compilation failed.");
        }
    }
}
