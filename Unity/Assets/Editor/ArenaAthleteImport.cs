using System;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace AkiliArena.Editor {
    sealed class ArenaAthleteImporter : AssetPostprocessor {
        void OnPreprocessModel(){
            if(!assetPath.EndsWith("/ArenaAthlete.fbx",StringComparison.Ordinal))return;
            var importer=(ModelImporter)assetImporter;
            importer.animationType=ModelImporterAnimationType.Generic;
            importer.optimizeGameObjects=false;
            importer.importAnimation=false;
            importer.importBlendShapes=false;
        }
    }
    sealed class ArenaAthleteBuildGate : IPreprocessBuildWithReport {
        public int callbackOrder=>20;
        public void OnPreprocessBuild(BuildReport report){
            var asset=AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Resources/ArenaAthlete.fbx");
            if(asset==null)throw new BuildFailedException("ArenaAthlete FBX missing.");
            var meshes=asset.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            if(meshes.Length<2||meshes.Any(m=>m.sharedMesh==null||m.bones==null||m.bones.Length==0))
                throw new BuildFailedException("ArenaAthlete imported skinning invalid.");
            var names=asset.GetComponentsInChildren<Transform>(true).Select(t=>t.name.Split(':').Last()).ToArray();
            foreach(var n in new[]{"pelvis","head","thigh_l","thigh_r","calf_l","calf_r","foot_l","foot_r","upperarm_l","upperarm_r","lowerarm_l","lowerarm_r","hand_l","hand_r"})
                if(!names.Contains(n,StringComparer.OrdinalIgnoreCase))throw new BuildFailedException("ArenaAthlete missing bone "+n);
            var renderers=asset.GetComponentsInChildren<Renderer>(true);
            if(!renderers.Any(m=>m.name.IndexOf("ArenaBareHands",StringComparison.OrdinalIgnoreCase)>=0)||!renderers.Any(m=>m.name.IndexOf("ArenaBoxingGlove",StringComparison.OrdinalIgnoreCase)>=0))
                throw new BuildFailedException("ArenaAthlete imported outfit variants missing.");
            Debug.Log("ArenaAthlete: rig, skinned mesh and sport gear import checks passed. Physical rendering still requires QA.");
        }
    }
}
