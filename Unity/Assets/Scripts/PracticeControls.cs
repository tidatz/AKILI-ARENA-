using System;
using UnityEngine;
using UnityEngine.UI;
namespace AkiliArena {
    public partial class ArenaClient {
        ArenaPad Pad(string icon,float x,float y,float w,float h,Action<float> change,Color color){
            var go=new GameObject(icon,typeof(RectTransform),typeof(CanvasRenderer));
            go.transform.SetParent(root,false);
            var rect=go.GetComponent<RectTransform>();rect.anchorMin=new Vector2(x,y);rect.anchorMax=new Vector2(x+w,y+h);
            rect.offsetMin=rect.offsetMax=Vector2.zero;
            var pad=go.AddComponent<ArenaPad>();pad.icon=icon;pad.color=color;pad.change=change;return pad;
        }
        void PracticePads(string mode){
            var session=practice;
            var drive=session.drive;
            if(mode=="racing"){
                Pad("wheel",.02f,.03f,.25f,.39f,v=>drive.player.steer=v,White);
                Pad("gas",.855f,.04f,.14f,.27f,v=>drive.player.gas=v,Accent);
                Pad("brake",.71f,.04f,.135f,.23f,v=>drive.player.brake=v,new Color(1,.61f,.37f));
                Pad("boost",.82f,.32f,.10f,.17f,v=>{if(v>0)ActionInput("boost");},Gold);
            }else if(mode=="boxing"){
                Pad("move",.02f,.03f,.20f,.34f,v=>session.Footwork=v,White);
                Pad("attack",.84f,.04f,.15f,.26f,v=>{if(v>0)ActionInput("attack");},Accent);
                Pad("block",.705f,.04f,.125f,.22f,v=>{if(v>0)ActionInput("block");},White);
                Pad("dodge",.58f,.03f,.11f,.20f,v=>{if(v>0)ActionInput("dodge");},White);
                Pad("counter",.77f,.32f,.11f,.19f,v=>{if(v>0)ActionInput("counter");},Gold);
                Pad("focus",.26f,.04f,.11f,.20f,v=>{if(v>0)ActionInput("focus");},Gold);
            }else{
                Pad("L",.04f,.04f,.22f,.32f,v=>{if(v>0)Step("L");},Accent);
                Pad("R",.74f,.04f,.22f,.32f,v=>{if(v>0)Step("R");},Accent);
                Pad("boost",.44f,.04f,.12f,.19f,v=>{if(v>0)ActionInput("boost");},Gold);
            }
        }
    }
}
