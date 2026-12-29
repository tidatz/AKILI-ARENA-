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
            PlayerSettings.bundleVersion="1.0.0-rc.4";PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
            PlayerSettings.allowedAutorotateToPortrait=false;PlayerSettings.allowedAutorotateToPortraitUpsideDown=false;
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android,"com.tidaacademy.akiliarena");
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.iOS,"com.tidaacademy.akiliarena");
            PlayerSettings.Android.bundleVersionCode=9;PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel26;
            PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
            PlayerSettings.insecureHttpOption=InsecureHttpOption.NotAllowed;
            string endpoint=Environment.GetEnvironmentVariable("ARENA_API_URL");
            if(string.IsNullOrWhiteSpace(endpoint))
                endpoint="https://akili-arena-production.up.railway.app";
            if(!string.IsNullOrWhiteSpace(endpoint)){
                if(!Uri.TryCreate(endpoint,UriKind.Absolute,out Uri u)||u.Scheme!="https"||u.AbsolutePath!="/"||!string.IsNullOrEmpty(u.UserInfo)||!string.IsNullOrEmpty(u.Query)||!string.IsNullOrEmpty(u.Fragment))throw new Exception("Server URL must be an HTTPS origin.");
                var target="Assets/Resources/ArenaEndpoint.txt";
                if(!File.Exists(target)||File.ReadAllText(target)!=endpoint){File.WriteAllText(target,endpoint);AssetDatabase.ImportAsset(target);}
            }
            else if(File.Exists("Assets/Resources/ArenaEndpoint.txt")){AssetDatabase.DeleteAsset("Assets/Resources/ArenaEndpoint.txt");}
            if((release||!EditorUserBuildSettings.development)&&endpoint!="https://akili-arena-production.up.railway.app")throw new Exception("Set ARENA_API_URL to the approved production origin.");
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

namespace AkiliArena.Editor {
    public sealed class PracticeChecks : UnityEditor.Build.IPreprocessBuildWithReport {
        [MenuItem("AKILI ARENA/Check player routing")]
        public static void CheckPlayerRouting(){
            foreach(string json in new[]{ "{}", "{\"room\":null}", "{\"room\":{}}", "{\"room\":{\"id\":\"\"}}" }){
                var idle=JsonUtility.FromJson<State>(json);
                idle.NormalizeRoom();
                if(idle.room!=null)throw new Exception("Idle player routed to a lobby");
            }
            foreach(string json in new[]{ "{}", "{\"token\":\"test\"}", "{\"user\":{\"id\":\"qa\"}}", "{\"role\":\"admin\",\"token\":\"test\",\"user\":{\"id\":\"qa\"}}" })
                if(JsonUtility.FromJson<State>(json).HasPlayerSession())throw new Exception("Invalid player login accepted");
            foreach(string json in new[]{ "{\"token\":\"test\",\"user\":{\"id\":\"qa\"}}", "{\"role\":\"player\",\"token\":\"test\",\"user\":{\"id\":\"qa\"}}" })
                if(!JsonUtility.FromJson<State>(json).HasPlayerSession())throw new Exception("Player login rejected");
            var joined=JsonUtility.FromJson<State>("{\"room\":{\"id\":\"r1\",\"status\":\"waiting\"}}");
            joined.NormalizeRoom();
            if(joined.room?.id!="r1")throw new Exception("Joined room discarded");
        }
        public int callbackOrder => 10;
        public void OnPreprocessBuild(BuildReport report){
            CheckPlayerRouting();
            foreach(string mode in new[]{"boxing","sprint","racing"})
            for(int level=0;level<4;level++){
                var session=new PracticeSession(mode,level,true,500+level);
                var r=session.view.room;
                var self=r.players[0];
                session.Press("attack");
                if(r.status!="countdown"||self.score!=0||r.players.Length!=(mode=="boxing"?2:4))throw new Exception("Invalid practice lobby");
                for(int tick=0;tick<2700&&r.status!="done";tick++){
                    session.Advance(.05f);
                    if(r.status!="active")continue;
                    if(mode=="racing"){
                        if(tick<100){
                            if(self.progress!=0)throw new Exception("Throttle released but car moved");
                        }else session.drive.player=session.drive.Pilot(0);
                        session.Press("boost");
                    }else if(mode=="sprint")session.Press(r.pattern[self.stepIndex%r.pattern.Length]);
                    else if(tick%12==0)session.Press("attack");
                }
                if(r.status!="done"||r.results.Length!=r.players.Length||r.results[0].rank!=1||
                    session.view.user.coins!=0||session.view.user.lp!=0||session.view.user.xp!=0||
                    (mode=="boxing"?self.score==0:self.correct==0))throw new Exception("Practice simulation failed "+mode+level);
                foreach(var result in r.results)if(result.reward!=0)throw new Exception("Rewards forbidden in practice");
                if(mode=="racing"&&!self.finished)throw new Exception("Pilot did not finish");
                if(mode!="boxing"&&r.players[1].progress<=0)throw new Exception("Inactive practice rival");
            }
            Debug.Log("AKILI PRACTICE PASSED 12/12");
        }
    }
}
