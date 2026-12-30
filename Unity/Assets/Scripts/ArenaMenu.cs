using UnityEngine;
using UnityEngine.UI;

namespace AkiliArena {
    public partial class ArenaClient {
        bool registering,networkIssue;
        bool effectsEnabled=true;
        string settingsBack="login",setupSport="boxing";
        Image sportHealth,sportStamina,sportFocus;
        Text sportVitalText;
        void RenderSportVitals(){
            var vital=Block(root,"Live athlete condition",new Vector2(.72f,.57f),new Vector2(.98f,.74f),Panel);Round(vital);
            sportVitalText=Strong(vital,"",18,White,new Vector2(.05f,.70f),new Vector2(.95f,.96f));
            sportHealth=Meter(vital,"Health or distance",new Vector2(.06f,.52f),new Vector2(.94f,.65f),new Color32(90,216,144,255));
            sportStamina=Meter(vital,"Stamina",new Vector2(.06f,.32f),new Vector2(.94f,.45f),Accent);
            sportFocus=Meter(vital,"Focus",new Vector2(.06f,.12f),new Vector2(.94f,.25f),Gold);
        }
        void RenderSportSetup(){
            bool boxing=setupSport=="boxing";
            Strong(root,boxing?"MIND BOXING":"SPRINT BATTLE",36,White,new Vector2(.05f,.75f),new Vector2(.95f,.85f));
            var poster=Block(root,"Sport artwork",new Vector2(.05f,.24f),new Vector2(.43f,.72f),Panel);Round(poster);Poster(poster,boxing?1:2,Vector2.zero,Vector2.one);
            Strong(poster,levels[practiceLevel]+" • "+Local("BURE","FREE"),24,Accent,new Vector2(.06f,.06f),new Vector2(.94f,.25f));
            var steps=Block(root,"Training plan",new Vector2(.46f,.24f),new Vector2(.95f,.72f),Panel);Round(steps);
            string[] instructions=boxing?new[]{
                Local("1. PUNCH huongeza pointi.","1. PUNCH earns points."),
                Local("2. BLOCK / DODGE hufungua COUNTER.","2. BLOCK / DODGE unlock COUNTER."),
                Local("3. FOCUS 100% hurejesha nguvu.","3. FOCUS at 100% restores stamina.")
            }:new[]{
                Local("1. Fuata LEFT au RIGHT inavyoonyeshwa.","1. Follow LEFT or RIGHT as shown."),
                Local("2. Zuia makosa; nguvu ikipungua, pumzika.","2. Avoid errors; rest to regain stamina."),
                Local("3. BOOST hufunguka focus ikifika 100%.","3. BOOST unlocks at 100% focus.")
            };
            for(int i=0;i<instructions.Length;i++){
                float y=.68f-i*.3f;Strong(steps,instructions[i],22,White,new Vector2(.06f,y),new Vector2(.94f,y+.28f));
            }
            Btn(root,"Rudi",new Vector2(.06f,.08f),new Vector2(.43f,.20f),()=>Render("practice"));
            Btn(root,Local("ANZA MAZOEZI","START PRACTICE"),new Vector2(.46f,.08f),new Vector2(.95f,.20f),()=>BeginSolo(setupSport),true);
        }
        readonly System.Collections.Generic.Dictionary<string,Button> onlineTiles=new System.Collections.Generic.Dictionary<string,Button>();
        Text racingTileInfo;
        Button privateHome,privateCopy,privateJoinButton;
        InputField privateCode;
        readonly System.Collections.Generic.List<Button> privateCreateButtons=new System.Collections.Generic.List<Button>();
        readonly System.Collections.Generic.Dictionary<string,Button> sportControls=new System.Collections.Generic.Dictionary<string,Button>();
        void LoadGamePreferences(){
            effectsEnabled=PlayerPrefs.GetInt("ArenaEffects",1)!=0;
            hapticsEnabled=PlayerPrefs.GetInt("ArenaHaptics",0)!=0;
            autoGas=PlayerPrefs.GetInt("ArenaAutoGas",0)!=0;
            ecoGraphics=PlayerPrefs.GetInt("ArenaEcoGraphics",0)!=0;
            practiceLevel=Mathf.Clamp(PlayerPrefs.GetInt("ArenaPracticeLevel",1),0,3);
            arcadeTrack=Mathf.Clamp(PlayerPrefs.GetInt("ArenaTrack",0),0,1);
            AudioListener.volume=effectsEnabled?1f:0f;
        }
        void SaveGamePreferences(){
            PlayerPrefs.SetInt("ArenaEffects",effectsEnabled?1:0);
            PlayerPrefs.SetInt("ArenaHaptics",hapticsEnabled?1:0);
            PlayerPrefs.SetInt("ArenaAutoGas",autoGas?1:0);
            PlayerPrefs.SetInt("ArenaEcoGraphics",ecoGraphics?1:0);
            PlayerPrefs.SetInt("ArenaPracticeLevel",practiceLevel);
            PlayerPrefs.SetInt("ArenaTrack",arcadeTrack);
            PlayerPrefs.Save();AudioListener.volume=effectsEnabled?1f:0f;
        }
        void RenderSettingsPage(){
            Strong(root,Local("Mipangilio ya mchezo","Game settings"),36,White,new Vector2(.06f,.75f),new Vector2(.94f,.85f));
            Strong(root,Local("Hifadhi chaguo kwenye kifaa hiki tu.","Preferences are saved on this device only."),22,Muted,new Vector2(.06f,.67f),new Vector2(.94f,.75f));
            Btn(root,Local("Sauti za mchezo: ","Sound effects: ")+(effectsEnabled?Local("WASHA","ON"):Local("ZIMWA","OFF")),new Vector2(.06f,.49f),new Vector2(.48f,.63f),()=>{effectsEnabled=!effectsEnabled;SaveGamePreferences();Render("settings");},effectsEnabled);
            Btn(root,ecoGraphics?Local("Grafiki nyepesi • 30 FPS","Light graphics • 30 FPS"):Local("Grafiki • 60 FPS","Graphics • 60 FPS"),new Vector2(.52f,.49f),new Vector2(.94f,.63f),()=>{ecoGraphics=!ecoGraphics;SaveGamePreferences();Render("settings");});
            Btn(root,autoGas?Local("Mbio: GASI AUTO","Racing: AUTO GAS"):Local("Mbio: GASI MANUAL","Racing: MANUAL GAS"),new Vector2(.06f,.31f),new Vector2(.48f,.45f),()=>{autoGas=!autoGas;SaveGamePreferences();Render("settings");},autoGas);
            Btn(root,english?"Language: English":"Lugha: Kiswahili",new Vector2(.52f,.31f),new Vector2(.94f,.45f),ToggleLanguage);
            Btn(root,Local("Mtetemo: ","Vibration: ")+(hapticsEnabled?Local("WASHA","ON"):Local("ZIMWA","OFF")),new Vector2(.06f,.12f),new Vector2(.48f,.26f),()=>{hapticsEnabled=!hapticsEnabled;SaveGamePreferences();Render("settings");},hapticsEnabled);
            Btn(root,"Rudi",new Vector2(.52f,.12f),new Vector2(.94f,.26f),()=>Render(settingsBack),true);
        }
        void UpdateSportControls(Room room,Athlete self){
            bool active=room.status=="active"&&!self.forfeit&&!self.finished&&(practice!=null||OnlineFresh);
            if(sportVitalText!=null){
                sportVitalText.text=(room.mode=="boxing"?"HP "+self.health+"%":Mathf.RoundToInt(self.progress)+"/"+room.distance+"m")+" • "+Local("NGUVU ","STA ")+self.stamina+"%";
                SetMeter(sportHealth,room.mode=="boxing"?self.health/100f:self.progress/Mathf.Max(1,room.distance));
                SetMeter(sportStamina,self.stamina/100f);SetMeter(sportFocus,self.focus/100f);
            }
            void Enable(string key,bool enabled){if(sportControls.TryGetValue(key,out var button))button.interactable=active&&enabled;}
            if(room.mode=="boxing"){
                bool fight=room.phase=="fight"&&self.health>0;
                Enable("attack",fight&&self.stamina>=7);Enable("block",fight&&self.stamina>=3);
                Enable("dodge",fight&&self.stamina>=6);Enable("counter",fight&&self.counter&&self.stamina>=8);
                Enable("focus",fight&&self.focus>=100);
            }else if(room.mode=="sprint"){
                Enable("L",true);Enable("R",true);Enable("boost",self.focus>=100&&!self.boost);
            }
        }
        float receivedAt;
        Button dailyButton;
        string Tip(string mode){
            if(mode=="racing")return Local("Mbio mpya: geuza kupitia njia yenye alama sahihi, tumia gasi, breki na NITRO. Ligi za zamani: chagua alama kisha BOOST.","New racing: steer through the correct checkpoint lane, use gas, brake and NITRO. Legacy leagues: match the symbol, then BOOST.");
            if(mode=="sprint")return Local("L ni LEFT, R ni RIGHT. Pumzika nguvu zikipungua.","Tap LEFT for L, RIGHT for R. Rest to regain stamina.");
            return Local("Zuia au kwepa, kisha COUNTER ikiwaka. FOCUS ukijaza 100%.","Block or dodge, then use COUNTER when available. FOCUS at 100%.");
        }
        void Guide(){
            Strong(root,Local("Jinsi ya kucheza","How to play"),34,White,new Vector2(.05f,.745f),new Vector2(.94f,.85f));
            string[] modes={"racing","boxing","sprint"};
            for(int i=0;i<3;i++){
                string mode=modes[i];float y=.55f-i*.155f;
                var row=Block(root,mode,new Vector2(.05f,y),new Vector2(.95f,y+.14f),Panel);Round(row);
                Strong(row,ModeName(mode),23,Accent,new Vector2(.02f,.4f),new Vector2(.28f,.93f));
                Strong(row,(i==1?"2":"4–8")+Local(" wachezaji"," players"),17,Muted,new Vector2(.02f,.1f),new Vector2(.28f,.45f));
                Strong(row,Tip(mode),21,White,new Vector2(.30f,.09f),new Vector2(.98f,.91f));
            }
            Btn(root,"Rudi",new Vector2(.05f,.09f),new Vector2(.45f,.205f),()=>Render(string.IsNullOrEmpty(token)?"login":"home"));
            Btn(root,Local("Mazoezi bila intaneti","Offline practice"),new Vector2(.49f,.09f),new Vector2(.95f,.205f),OpenPractice,true);
        }
        Texture2D sports,shade;
        Sprite tile;
        Text submitLabel;
        const string Art="ArenaSports";
        void Round(RectTransform rect){
            if(tile==null){
                var t=new Texture2D(32,32,TextureFormat.RGBA32,false);
                for(int y=0;y<32;y++)for(int x=0;x<32;x++){
                    float dx=Mathf.Max(0,Mathf.Abs(x-15.5f)-4),dy=Mathf.Max(0,Mathf.Abs(y-15.5f)-4);
                    t.SetPixel(x,y,new Color(1,1,1,Mathf.Clamp01(12-Mathf.Sqrt(dx*dx+dy*dy))));
                }
                t.Apply(false,true);tile=Sprite.Create(t,new Rect(0,0,32,32),new Vector2(.5f,.5f),100,0,SpriteMeshType.FullRect,new Vector4(14,14,14,14));
            }
            var img=rect.GetComponent<Image>();img.sprite=tile;img.type=Image.Type.Sliced;
        }
        RawImage Picture(Transform parent,Texture2D texture,Vector2 lo,Vector2 hi,Rect uv){
            var obj=new GameObject("Artwork",typeof(RectTransform),typeof(RawImage));
            obj.transform.SetParent(parent,false);
            var pic=obj.GetComponent<RawImage>();pic.texture=texture;pic.uvRect=uv;pic.raycastTarget=false;
            var r=pic.rectTransform;r.anchorMin=lo;r.anchorMax=hi;r.offsetMin=r.offsetMax=Vector2.zero;
            return pic;
        }
        void Poster(Transform parent,int sport,Vector2 lo,Vector2 hi){
            if(sports==null)sports=Resources.Load<Texture2D>(Art);
            if(sports==null)return;
            var uv=sport<0?new Rect(.01f,.02f,.98f,.96f):new Rect(sport/3f+.005f,sport==0 ? .36f : .55f,.322f,.255f);
            Picture(parent,sports,lo,hi,uv);
            if(shade==null){
                shade=new Texture2D(1,128,TextureFormat.RGBA32,false);shade.wrapMode=TextureWrapMode.Clamp;
                for(int i=0;i<128;i++)shade.SetPixel(0,i,new Color(.02f,.05f,.10f,Mathf.SmoothStep(1,0,i/74f)));
                shade.Apply(false,true);
            }
            Picture(parent,shade,lo,hi,new Rect(0,0,1,1));
        }
        Text Strong(Transform parent,string s,int size,Color tint,Vector2 lo,Vector2 hi){
            var label=Label(parent,s,size,tint,lo,hi);
            label.fontStyle=FontStyle.Bold;label.resizeTextForBestFit=true;
            label.resizeTextMinSize=14;label.resizeTextMaxSize=size;return label;
        }
        void AuthTab(bool create){
            if(create==registering)return;
            string address=email.text;
            registering=create;error="";Render("login");email.text=address;
        }
        void AccessPanel(){
            nickname=null;inviteInput=null;urlInput=null;
            Poster(root,-1,new Vector2(0,.075f),new Vector2(.49f,.875f));
            Strong(root,Local("MAZOEZI BURE • HUHITAJI AKAUNTI","FREE PRACTICE • NO ACCOUNT"),19,Accent,new Vector2(.04f,.32f),new Vector2(.47f,.38f));
            Strong(root,Local("Chagua kasi yako.","Find your pace."),40,White,new Vector2(.04f,.235f),new Vector2(.48f,.33f));
            Btn(root,Local("CHEZA BURE SASA","PLAY FREE NOW"),new Vector2(.04f,.115f),new Vector2(.44f,.213f),OpenPractice,true);
            body=Block(root,"Player access",new Vector2(.51f,.08f),new Vector2(.98f,.86f),Panel);Round(body);
            Btn(body,"Ingia",new Vector2(.05f,.845f),new Vector2(.49f,.975f),()=>AuthTab(false),!registering);
            Btn(body,"Jisajili",new Vector2(.51f,.845f),new Vector2(.95f,.975f),()=>AuthTab(true),registering);
            Strong(body,registering?Local("Akaunti mpya • 100 AC bure","New account • 100 AC free"):Local("Karibu tena","Welcome back"),28,White,new Vector2(.055f,.72f),new Vector2(.95f,.835f));
            if(registering){
                nickname=Field(body,Local("Jina la mchezaji (2–24)","Player name (2–24)"),new Vector2(.05f,.625f),new Vector2(.95f,.73f));
                nickname.characterLimit=24;
            }
            float offset=registering?.05f:.085f;
            email=Field(body,Local("Barua pepe","Email address"),new Vector2(.05f,.455f+offset),new Vector2(.95f,.575f+offset),InputField.ContentType.EmailAddress);
            password=Field(body,Local("Nenosiri (angalau 12)","Password (12 or more)"),new Vector2(.05f,.315f+offset),new Vector2(.715f,.435f+offset),InputField.ContentType.Password);
            var reveal=Btn(body,Local("Onyesha","Show"),new Vector2(.72f,.315f+offset),new Vector2(.95f,.435f+offset),()=>{});
            var caption=reveal.GetComponentInChildren<Text>();caption.fontSize=19;caption.color=Accent;
            reveal.onClick.AddListener(()=>{
                bool show=password.inputType==InputField.InputType.Password;
                password.inputType=show?InputField.InputType.Standard:InputField.InputType.Password;
                password.ForceLabelUpdate();caption.text=show?Local("Ficha","Hide"):Local("Onyesha","Show");
            });
            if(registering){inviteInput=Field(body,Local("Msimbo wa mwaliko (ikiwa unahitajika)","Invitation code (if required)"),new Vector2(.05f,.25f),new Vector2(.95f,.355f),InputField.ContentType.Password);inviteInput.characterLimit=40;}
            var submit=Btn(body,registering?Local("Fungua akaunti","Create account"):T("Ingia"),new Vector2(.05f,registering?.105f:.145f),new Vector2(.95f,registering?.235f:.285f),()=>AccessAccount(registering),true);
            submitLabel=submit.GetComponentInChildren<Text>();
            if(registering)Btn(body,Local("Faragha","Privacy"),new Vector2(.23f,.012f),new Vector2(.77f,.095f),()=>{if(ArenaConfig.IsAllowed(ArenaConfig.Endpoint))Application.OpenURL(ArenaConfig.Endpoint+"/privacy.html");});
            else {
                Btn(body,Local("Umesahau nenosiri?","Forgot password?"),new Vector2(.05f,.012f),new Vector2(.57f,.132f),OpenRecoveryPage);
                Btn(body,Local("Msaada","Help"),new Vector2(.59f,.012f),new Vector2(.95f,.132f),OpenHelpPage);
            }
            status.color=new Color32(255,189,133,255);status.resizeTextForBestFit=true;status.resizeTextMaxSize=22;status.resizeTextMinSize=14;
        }
        void SportTile(string name,string description,string mode,float x,float x2){
            int i=mode=="racing"?0:mode=="boxing"?1:2;
            Color tint=i==0?Accent:i==1?new Color32(255,158,98,255):new Color32(180,161,255,255);
            var box=Block(root,name,new Vector2(x,.215f),new Vector2(x2,.69f),Panel);Round(box);
            Poster(box,i,new Vector2(0,.36f),Vector2.one);
            Strong(box,name,26,White,new Vector2(.05f,.385f),new Vector2(.98f,.525f));
            var line=Label(box,T(description).Replace("\n"," • "),17,Muted,new Vector2(.05f,.22f),new Vector2(.96f,.38f));
            line.resizeTextForBestFit=true;line.resizeTextMinSize=13;line.resizeTextMaxSize=17;
            var join=Btn(box,Local("Jiunge  •  10 AC","Join  •  10 AC"),new Vector2(.045f,.04f),new Vector2(.955f,.222f),()=>{if(mode=="racing"){
                if(state?.features?.arcadeRacing==false)OpenPracticeRace();else OpenOnlineRace();
            }else Post("join",JsonUtility.ToJson(new Join{mode=mode}));},true);
            onlineTiles[mode]=join;if(mode=="racing")racingTileInfo=line;
            join.GetComponent<Image>().color=tint;RefreshOnlineTiles();
        }
        void OpenPracticeRace(){
            if(state?.room!=null)return;
            OpenPractice();Render("raceSetup");
        }
        void RefreshOnlineTiles(){
            foreach(var pair in onlineTiles){
                bool racing=pair.Key=="racing",practiceOnly=racing&&state?.features?.arcadeRacing==false;
                var b=pair.Value;if(b==null)continue;
                b.interactable=practiceOnly||OnlineFresh;
                var caption=b.GetComponentInChildren<Text>();
                if(caption!=null)caption.text=practiceOnly?Local("CHEZA BURE • OFFLINE","PLAY FREE • OFFLINE"):
                    !OnlineFresh?Local("INAUNGANISHA…","CONNECTING…"):
                    racing&&state?.features==null?Local("KAGUA UPATIKANAJI","CHECK AVAILABILITY"):Local("Jiunge • 10 AC","Join • 10 AC");
                if(racing&&racingTileInfo!=null)racingTileInfo.text=practiceOnly?
                    Local("Online bado imefungwa. Circuit mbili za mazoezi.","Online disabled. Two practice circuits."):
                    state?.features==null?Local("Kagua hali ya mbio za online.","Check online racing availability."):
                    Local("4–8 wachezaji • geuza, gasi, breki, nitro.","4–8 players • steer, gas, brake, nitro.");
            }
        }
        void RenderPrivateRooms(){
            Strong(root,Local("Vyumba vya kirafiki","PRIVATE FRIENDLY ROOMS"),34,White,new Vector2(.06f,.745f),new Vector2(.94f,.85f));
            Strong(root,Local("Hakuna ada, AC, XP au LP. Mwenzako anahitaji msimbo wa mwaliko.","No fees, AC, XP or LP. Your friend needs an invitation code."),20,Muted,new Vector2(.06f,.65f),new Vector2(.94f,.74f));
            Strong(root,Local("Unda chumba","Create a room"),24,Accent,new Vector2(.06f,.53f),new Vector2(.43f,.63f));
            privateCreateButtons.Clear();
            privateCreateButtons.Add(Btn(root,"BOXING",new Vector2(.06f,.40f),new Vector2(.32f,.52f),()=>Post("private-room/create",JsonUtility.ToJson(new Join{mode="boxing"})),true));
            privateCreateButtons.Add(Btn(root,"SPRINT",new Vector2(.34f,.40f),new Vector2(.60f,.52f),()=>Post("private-room/create",JsonUtility.ToJson(new Join{mode="sprint"})),true));
            if(state?.features?.arcadeRacing==true)privateCreateButtons.Add(Btn(root,"RACING",new Vector2(.62f,.40f),new Vector2(.94f,.52f),()=>Post("private-room/create",JsonUtility.ToJson(new Join{mode="racing",track=arcadeTrack})),true));
            privateCode=Field(root,Local("Weka msimbo wa mwaliko","Enter invitation code"),new Vector2(.06f,.24f),new Vector2(.64f,.36f),InputField.ContentType.Standard);privateCode.characterLimit=32;
            privateJoinButton=Btn(root,Local("Jiunge","Join"),new Vector2(.66f,.24f),new Vector2(.94f,.36f),()=>{
                var code=privateCode.text.Trim();if(!System.Text.RegularExpressions.Regex.IsMatch(code,"^[a-fA-F0-9]{32}$")){error=Local("Hakiki msimbo wa mwaliko wenye alama 32.","Check the 32-character invitation code.");uiDirty=true;return;}
                privateCode.text="";Post("private-room/join",JsonUtility.ToJson(new PrivateJoin{code=code}));
            },true);
            Btn(root,"Rudi",new Vector2(.35f,.08f),new Vector2(.65f,.20f),()=>Render("home"));
            RefreshPrivateButtons();
        }
        void RefreshPrivateButtons(){
            bool enabled=OnlineFresh&&state?.features?.privateRooms==true;
            if(privateHome!=null){privateHome.gameObject.SetActive(state?.features?.privateRooms==true);privateHome.interactable=enabled;}
            if(screen!="privateRooms")return;
            foreach(var b in privateCreateButtons)if(b!=null)b.interactable=enabled;
            if(privateJoinButton!=null)privateJoinButton.interactable=enabled;
        }
        void CopyPrivateInvite(){
            if(!OnlineFresh||state?.room?.privateRoom!=true||state.room.privateInvite==null||state.serverTime>=state.room.privateExpiresAt)return;
            GUIUtility.systemCopyBuffer=state.room.privateInvite;error=Local("Msimbo umenakiliwa. Mpe rafiki unayemwamini.","Code copied. Share only with a trusted friend.");receivedAt=Time.unscaledTime+6;uiDirty=true;
        }
    }
}
