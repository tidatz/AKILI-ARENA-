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
            PlayerSettings.bundleVersion="1.0.0-alpha.1";PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
            PlayerSettings.allowedAutorotateToPortrait=false;PlayerSettings.allowedAutorotateToPortraitUpsideDown=false;
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android,"com.tidaacademy.akiliarena");
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.iOS,"com.tidaacademy.akiliarena");
            PlayerSettings.Android.bundleVersionCode=1;PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
            PlayerSettings.insecureHttpOption=InsecureHttpOption.NotAllowed;
            string endpoint=Environment.GetEnvironmentVariable("ARENA_API_URL");
            if(!string.IsNullOrWhiteSpace(endpoint)){
                if(!Uri.TryCreate(endpoint,UriKind.Absolute,out Uri u)||u.Scheme!="https")throw new Exception("Server URL must use HTTPS.");
                var target="Assets/Resources/ArenaEndpoint.txt";
                if(!File.Exists(target)||File.ReadAllText(target)!=endpoint){File.WriteAllText(target,endpoint);AssetDatabase.ImportAsset(target);}
            }
            var icon=AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Brand/arena-logo.png");
            if(icon!=null)PlayerSettings.SetIconsForTargetGroup(BuildTargetGroup.Android,new[]{icon});
            AssetDatabase.SaveAssets();
        }
        // Unity Build Automation pre-export method. It never embeds secrets.
        public static void PreExport(){Configure();}
        public static void AndroidBuild(){
            Configure();Directory.CreateDirectory("Builds");
            var report=BuildPipeline.BuildPlayer(new[]{ScenePath},"Builds/AKILI-ARENA.apk",BuildTarget.Android,BuildOptions.None);
            if(report.summary.result!=BuildResult.Succeeded)throw new Exception("Android compilation failed.");
        }
    }
}
