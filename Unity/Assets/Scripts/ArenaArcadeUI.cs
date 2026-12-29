using System;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace AkiliArena {
    public partial class ArenaClient {
        ArenaHoldControl steerLeft,steerRight,gas,brakePedal;
        Text speedReadout,raceReadout,gateReadout,boostReadout,raceAlert;
        Image progressFill,nitroFill;
        Button nitroButton;
        bool keyboardBoost,autoGas,ecoGraphics;
        int arcadeTrack;
        bool IsArcade=>practice?.Drive!=null;
        void ResetArcadeInput(){
            foreach(var control in new[]{steerLeft,steerRight,gas,brakePedal})if(control!=null)control.ResetHold();
            practice?.Drive?.ClearControls();keyboardBoost=false;
        }
        void OnApplicationFocus(bool focus){if(!focus)ResetArcadeInput();}
        ArenaHoldControl HoldPad(string text,Vector2 min,Vector2 max,Color normal){
            var r=Block(root,text,min,max,normal);Round(r);
            var label=Label(r,text,32,White,new Vector2(.02f,.05f),new Vector2(.98f,.95f),TextAnchor.MiddleCenter);
            label.fontStyle=FontStyle.Bold;label.resizeTextForBestFit=true;label.resizeTextMinSize=16;label.resizeTextMaxSize=32;
            var pad=r.gameObject.AddComponent<ArenaHoldControl>();pad.SetColors(r.GetComponent<Image>(),normal,new Color32(46,152,144,250));return pad;
        }
        Image Meter(Transform parent,string name,Vector2 min,Vector2 max,Color tint){
            var track=Block(parent,name,min,max,new Color32(35,55,72,242));Round(track);
            var fill=Block(track,name+" fill",Vector2.zero,Vector2.one,tint);Round(fill);
            var img=fill.GetComponent<Image>();img.raycastTarget=false;return img;
        }
        static void SetMeter(Image marker,float value){
            if(marker==null)return;
            var r=marker.rectTransform;r.anchorMax=new Vector2(Mathf.Clamp01(value),1f);r.offsetMax=Vector2.zero;
        }
        string TrackTitle()=>arcadeTrack==0?"NEON CIRCUIT":"SUNSET RIDGE";
        string RaceBestKey()=> "ArenaPracticeBest."+arcadeTrack+"."+practiceLevel;
        string FormatRaceTime(int milliseconds)=>(milliseconds/1000f).ToString("0.00")+"s";
        void RecordOfflineBest(){
            if(!IsArcade)return;var c=practice.Drive.Cars[0];
            if(!c.Finished||c.FinishMs<=0)return;
            string key=RaceBestKey();int best=PlayerPrefs.GetInt(key,0);
            if(best==0||c.FinishMs<best){PlayerPrefs.SetInt(key,c.FinishMs);PlayerPrefs.Save();}
        }
        void RenderRaceSetup(){
            Label(root,Local("SPEED RACING • CHAGUA CIRCUIT","SPEED RACING • CHOOSE CIRCUIT"),32,White,new Vector2(.04f,.74f),new Vector2(.96f,.85f),TextAnchor.MiddleCenter);
            Btn(root,"NEON CIRCUIT",new Vector2(.06f,.54f),new Vector2(.48f,.70f),()=>{arcadeTrack=0;Render("raceSetup");},arcadeTrack==0);
            Btn(root,"SUNSET RIDGE",new Vector2(.52f,.54f),new Vector2(.94f,.70f),()=>{arcadeTrack=1;Render("raceSetup");},arcadeTrack==1);
            Btn(root,Local("MANUAL GASI","MANUAL GAS"),new Vector2(.06f,.40f),new Vector2(.48f,.52f),()=>{autoGas=false;Render("raceSetup");},!autoGas);
            Btn(root,Local("AUTO GASI","AUTO GAS"),new Vector2(.52f,.40f),new Vector2(.94f,.52f),()=>{autoGas=true;Render("raceSetup");},autoGas);
            Btn(root,Local("30 FPS • GRAPHICS NYEPESI","30 FPS • LIGHT GRAPHICS"),new Vector2(.06f,.28f),new Vector2(.48f,.385f),()=>{ecoGraphics=true;Render("raceSetup");},ecoGraphics);
            Btn(root,Local("60 FPS • VIVULI","60 FPS • SHADOWS"),new Vector2(.52f,.28f),new Vector2(.94f,.385f),()=>{ecoGraphics=false;Render("raceSetup");},!ecoGraphics);
            int record=PlayerPrefs.GetInt(RaceBestKey(),0);
            Label(root,levels[practiceLevel]+"  •  "+(record>0?Local("REKODI ","BEST ")+FormatRaceTime(record):Local("WEKA REKODI MPYA","SET YOUR FIRST RECORD")),20,Gold,new Vector2(.08f,.225f),new Vector2(.92f,.275f),TextAnchor.MiddleCenter);
            Btn(root,"Rudi",new Vector2(.16f,.08f),new Vector2(.41f,.215f),()=>Render("practice"));
            Btn(root,Local("ANZA MBIO","START RACE"),new Vector2(.45f,.08f),new Vector2(.84f,.215f),()=>BeginSolo("racing"),true);
        }
        void RenderArcadeHud(){
            var panel=new Color32(8,20,34,222);
            var left=Block(root,"Race position",new Vector2(.018f,.68f),new Vector2(.222f,.86f),panel);Round(left);
            raceReadout=Label(left,"",30,White,new Vector2(.075f,.08f),new Vector2(.95f,.94f));raceReadout.fontStyle=FontStyle.Bold;raceReadout.resizeTextForBestFit=true;raceReadout.resizeTextMinSize=16;raceReadout.resizeTextMaxSize=30;
            var right=Block(root,"Speed and progress",new Vector2(.775f,.64f),new Vector2(.982f,.86f),panel);Round(right);
            speedReadout=Label(right,"0 km/h",39,White,new Vector2(.06f,.38f),new Vector2(.94f,.98f),TextAnchor.MiddleCenter);speedReadout.fontStyle=FontStyle.Bold;speedReadout.resizeTextForBestFit=true;speedReadout.resizeTextMinSize=16;speedReadout.resizeTextMaxSize=39;
            progressFill=Meter(right,"Distance",new Vector2(.08f,.20f),new Vector2(.92f,.31f),Accent);
            raceAlert=Label(right,"",18,Gold,new Vector2(.04f,.01f),new Vector2(.96f,.20f),TextAnchor.MiddleCenter);
            var gate=Block(root,"Next checkpoint",new Vector2(.245f,.695f),new Vector2(.755f,.86f),panel);Round(gate);
            gateReadout=Label(gate,"",25,White,new Vector2(.025f,.025f),new Vector2(.975f,.975f),TextAnchor.MiddleCenter);gateReadout.fontStyle=FontStyle.Bold;gateReadout.resizeTextForBestFit=true;gateReadout.resizeTextMinSize=15;gateReadout.resizeTextMaxSize=25;
            steerLeft=HoldPad("<",new Vector2(.025f,.08f),new Vector2(.165f,.275f),panel);
            steerRight=HoldPad(">",new Vector2(.18f,.08f),new Vector2(.32f,.275f),panel);
            brakePedal=HoldPad(Local("BREKI","BRAKE"),new Vector2(.685f,.08f),new Vector2(.825f,.275f),new Color32(111,44,50,230));
            gas=HoldPad(autoGas?Local("AUTO","AUTO"):Local("GASI","GAS"),new Vector2(.84f,.08f),new Vector2(.98f,.275f),new Color32(11,95,84,236));
            nitroButton=Btn(root,"NITRO",new Vector2(.84f,.30f),new Vector2(.98f,.43f),()=>practice?.Drive?.Boost(),true);
            nitroReadout=Label(root,"NITRO  0%",18,White,new Vector2(.36f,.155f),new Vector2(.64f,.20f),TextAnchor.MiddleCenter);
            nitroFill=Meter(root,"Nitro",new Vector2(.36f,.105f),new Vector2(.64f,.145f),Gold);
            Btn(root,"CAM",new Vector2(.15f,.57f),new Vector2(.235f,.655f),world.ToggleArcadeCamera);
            Btn(root,Local("Acha","Leave"),new Vector2(.02f,.57f),new Vector2(.13f,.655f),()=>Render("confirmLeave"));
        }
        void ReadArcadeInput(){
            var drive=practice?.Drive;if(drive==null)return;
            if(screen!="match"||!Application.isFocused){drive.ClearControls();return;}
            bool left=(steerLeft!=null&&steerLeft.Held)||UnityEngine.Input.GetKey(KeyCode.LeftArrow)||UnityEngine.Input.GetKey(KeyCode.A);
            bool right=(steerRight!=null&&steerRight.Held)||UnityEngine.Input.GetKey(KeyCode.RightArrow)||UnityEngine.Input.GetKey(KeyCode.D);
            drive.Steering=(right?1:0)-(left?1:0);
            drive.Throttle=autoGas||(gas!=null&&gas.Held)||UnityEngine.Input.GetKey(KeyCode.UpArrow)||UnityEngine.Input.GetKey(KeyCode.W)?1:0;
            drive.Brake=(brakePedal!=null&&brakePedal.Held)||UnityEngine.Input.GetKey(KeyCode.DownArrow)||UnityEngine.Input.GetKey(KeyCode.S)?1:0;
            bool b=UnityEngine.Input.GetKey(KeyCode.Space);if(b&&!keyboardBoost)drive.Boost();keyboardBoost=b;
        }
        void RefreshArcadeHud(){
            var drive=practice.Drive;var self=drive.Cars[0];
            if(raceReadout!=null){
                int position=1+drive.Cars.Skip(1).Count(c=>self.Finished?c.Finished&&c.FinishMs<self.FinishMs:c.Finished||c.Progress>self.Progress);
                raceReadout.text=position+" / 4\n"+Local("NAFASI","POSITION")+"  •  "+(int)self.Progress+"m";
            }
            if(speedReadout!=null)speedReadout.text=Mathf.RoundToInt(self.Speed*3.6f)+" km/h";
            SetMeter(progressFill,self.Progress/ArcadeRaceDrive.Distance);
            SetMeter(nitroFill,self.Boosting?self.NitroSeconds/2.4f:self.Focus/100f);
            if(nitroReadout!=null)nitroReadout.text=self.Boosting?"NITRO ACTIVE":"NITRO  "+(int)self.Focus+"%";
            if(nitroButton!=null)nitroButton.interactable=self.Focus>=100&&!self.Boosting&&!self.Finished;
            if(raceAlert!=null)raceAlert.text=self.Finished?Local("UMEMALIZA","FINISHED"):self.OffRoad?Local("RUDI BARABARANI","OFF TRACK"):self.ContactSeconds>0?Local("GONGANO","CONTACT"):self.Correct+" / "+ArcadeRaceDrive.GateCount+Local(" SAHIHI"," CORRECT");
            if(gateReadout!=null){
                if(self.Finished)gateReadout.text=Local("UMEMALIZA • SUBIRI MATOKEO","FINISHED • WAIT FOR RESULTS");
                else if(self.Passed>=ArcadeRaceDrive.GateCount)gateReadout.text=Local("MWISHO WA MBIO","FINAL STRAIGHT");
                else{
                    var g=drive.Gates[self.Passed];
                    gateReadout.text=Local("LENGA ","TARGET ")+GateLabel(g.Choices[g.Target])+"  •  "+Mathf.CeilToInt(g.Distance-self.Progress)+" m\n1: "+GateLabel(g.Choices[0])+"     2: "+GateLabel(g.Choices[1])+"     3: "+GateLabel(g.Choices[2]);
                }
            }
        }
    }
}
