using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UI;
using UnityEngine.EventSystems;

namespace AkiliArena {
    public partial class ArenaClient : MonoBehaviour {
        static readonly Color Navy=new Color32(7,18,30,255), Panel=new Color32(15,35,52,245), Accent=new Color32(41,228,192,255), White=new Color32(235,247,250,255), Muted=new Color32(162,188,202,255), Gold=new Color32(250,194,78,255);
        State state; string endpoint,token,screen="",error=""; bool busy,polling,uiDirty,inputPending,english; string registrationId,recoverySecret; LeagueEvent selectedEvent;
        Canvas canvas; RectTransform root,body,top,bottom; Text wallet,status,title,scoreboard,challenger;
        InputField email,password,nickname,urlInput,newPassword,inviteInput; Font font; ArenaWorld world; GameObject loginPanel;
        float nextPoll, lastSuccess; int leaguePage; LeagueEvent[] leagueCache=Array.Empty<LeagueEvent>(); readonly Dictionary<Button,LeagueEvent> leagueJoinButtons=new Dictionary<Button,LeagueEvent>(); readonly Dictionary<string,Button> buyButtons=new Dictionary<string,Button>(),equipButtons=new Dictionary<string,Button>(); bool appPaused;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)] static void Boot() {
            if(FindFirstObjectByType<ArenaClient>()==null)new GameObject("Akili Arena").AddComponent<ArenaClient>();
        }
        void Awake() {
            english=PlayerPrefs.GetString("ArenaLanguage","sw")=="en";LoadGamePreferences();Application.targetFrameRate=ecoGraphics?30:60; Screen.sleepTimeout=SleepTimeout.SystemSetting; endpoint=ArenaConfig.Endpoint;
            if(FindFirstObjectByType<EventSystem>()==null)new GameObject("Event System",typeof(EventSystem),typeof(StandaloneInputModule));
            font=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var go=new GameObject("Arena Canvas",typeof(RectTransform),typeof(Canvas),typeof(CanvasScaler),typeof(GraphicRaycaster));
            canvas=go.GetComponent<Canvas>();canvas.renderMode=RenderMode.ScreenSpaceOverlay;var scaler=go.GetComponent<CanvasScaler>();scaler.uiScaleMode=CanvasScaler.ScaleMode.ScaleWithScreenSize;scaler.referenceResolution=new Vector2(1280,720);scaler.matchWidthOrHeight=.5f;
            var safe=new GameObject("Safe Area",typeof(RectTransform));safe.transform.SetParent(go.transform,false);root=safe.GetComponent<RectTransform>();FitScreen(); world=new GameObject("Arena World").AddComponent<ArenaWorld>(); Render("login");
        }
        Rect lastArea;
        int lastWidth,lastHeight;
        void FitScreen(){
            int w=Screen.width,h=Screen.height;
            var area=Screen.safeArea;
            if(w<=0||h<=0||area.width<=0||area.height<=0)return;
            if(lastArea==area&&w==lastWidth&&h==lastHeight)return;
            lastArea=area;lastWidth=w;lastHeight=h;
            root.anchorMin=new Vector2(area.xMin/w,area.yMin/h);
            root.anchorMax=new Vector2(area.xMax/w,area.yMax/h);
            root.offsetMin=root.offsetMax=Vector2.zero;
        }
        PracticeSession practice;
        State liveView;
        string seenQueueNotice;
        int practiceLevel=1;
        readonly ArenaRequestFence requestFence=new ArenaRequestFence();
        bool previousFresh;
        bool OnlineFresh=>ArenaAccessPolicy.Fresh(!string.IsNullOrEmpty(token),networkIssue,Time.unscaledTime-lastSuccess);
        void ResetSessionFence(){requestFence.NewSession();polling=false;inputPending=false;drivePending=false;busy=false;previousFresh=false;lastSuccess=-1000;}

        readonly string[] levels={"Easy","Normal","Hard","Legendary"};
        string Local(string sw,string en)=>english?en:sw;
        void OpenPractice(){
            if(state?.room!=null)return;
            ResetSessionFence();liveView=state;error="";Render("practice");
        }
        void ClosePractice(){
            practice=null;state=liveView;liveView=null;ResetSessionFence();
            error="";nextPoll=0;
            Render(string.IsNullOrEmpty(token)?"login":"home");
        }
        void BeginSolo(string mode){
            practice=new PracticeSession(mode,practiceLevel,english,mode=="racing"?7331+arcadeTrack*173+practiceLevel:Guid.NewGuid().GetHashCode(),mode=="racing"?arcadeTrack:0);
            state=practice.view;Render("lobby");
        }
        void SoloMenu(){
            Label(root,Local("Mazoezi • Bila intaneti","Practice • Offline"),34,White,new Vector2(.06f,.73f),new Vector2(.94f,.85f));
            Label(root,Local("Chagua ugumu, kisha mchezo. Coins na LP hazibadiliki.","Choose difficulty, then a game. Coins and LP stay unchanged."),22,Muted,new Vector2(.06f,.64f),new Vector2(.95f,.73f));
            for(int i=0;i<4;i++){
                int n=i;float x=.06f+i*.225f;
                Btn(root,levels[i],new Vector2(x,.49f),new Vector2(x+.205f,.61f),()=>{practiceLevel=n;SaveGamePreferences();Render("practice");},i==practiceLevel);
            }
            string[] modes={"racing","boxing","sprint"};
            for(int i=0;i<3;i++){
                string m=modes[i];float x=.06f+i*.30f;
                Btn(root,ModeName(m)+"\n"+(m=="racing"?Local("DRIVE • 3 BOTS","DRIVE • 3 BOTS"):i==1?"1 BOT":"3 BOTS"),new Vector2(x,.25f),new Vector2(x+.28f,.44f),()=>{if(m=="racing")Render("raceSetup");else {setupSport=m;Render("sportSetup");}},true);
            }
            Btn(root,"Rudi",new Vector2(.35f,.09f),new Vector2(.65f,.21f),ClosePractice);
        }
        void Update() {
            FitScreen();
            if(appPaused)return;
            if(receivedAt>0&&Time.unscaledTime>receivedAt&&!networkIssue){
                receivedAt=0;error="";uiDirty=true;
            }
            if(screen=="practice"||screen=="raceSetup"||screen=="sportSetup")return;
            if(practice!=null){
                if(!Application.isFocused)return;
                if(IsArcade)ReadArcadeInput();
                if(screen!="confirmLeave"&&practice.Advance(Time.deltaTime))uiDirty=true;
                if(uiDirty){uiDirty=false;Refresh();}
                return;
            }
            if(liveDrive!=null&&screen=="match"){ReadArcadeInput();TickRemoteDrive();}
            if(!string.IsNullOrEmpty(token)&&!polling&&!busy&&Time.unscaledTime>=nextPoll){nextPoll=Time.unscaledTime+(state?.room?.status=="active" ? (state.room.ruleset=="arcade-v2"?.20f:.45f) : state?.room==null ? 2f : .8f);StartCoroutine(Poll());}
            bool fresh=OnlineFresh;
            if(fresh!=previousFresh){previousFresh=fresh;uiDirty=true;if(!fresh)ResetArcadeInput();}
            if(uiDirty){uiDirty=false;Refresh();}
            if(status!=null&&!fresh&&!string.IsNullOrEmpty(token))status.text=Local("Inaunganisha tena… • usirudie ombi","Reconnecting… • do not repeat requests");
        }
        RectTransform Block(Transform parent,string name,Vector2 min,Vector2 max,Color bg) {
            var go=new GameObject(name,typeof(RectTransform),typeof(Image));go.transform.SetParent(parent,false);var r=go.GetComponent<RectTransform>();r.anchorMin=min;r.anchorMax=max;r.offsetMin=Vector2.zero;r.offsetMax=Vector2.zero;go.GetComponent<Image>().color=bg;return r;
        }
        Text Label(Transform parent,string text,int size,Color c,Vector2 min,Vector2 max,TextAnchor align=TextAnchor.MiddleLeft){
            var go=new GameObject("Text",typeof(RectTransform),typeof(Text));go.transform.SetParent(parent,false);var r=go.GetComponent<RectTransform>();r.anchorMin=min;r.anchorMax=max;r.offsetMin=Vector2.zero;r.offsetMax=Vector2.zero;var t=go.GetComponent<Text>();t.font=font;t.supportRichText=false;t.text=T(text);t.fontSize=size;t.color=c;t.alignment=align;t.horizontalOverflow=HorizontalWrapMode.Wrap;t.verticalOverflow=VerticalWrapMode.Truncate;t.raycastTarget=false;return t;
        }
        Button Btn(Transform parent,string text,Vector2 min,Vector2 max,Action act,bool primary=false){
            var r=Block(parent,text,min,max,primary?Accent:Panel);Round(r);var b=r.gameObject.AddComponent<Button>();b.targetGraphic=r.GetComponent<Image>();
            var colors=b.colors;colors.highlightedColor=new Color(.8f,.9f,.95f);colors.pressedColor=new Color(.6f,.75f,.78f);b.colors=colors;
            var caption=Label(r,text,23,primary?Navy:White,new Vector2(.03f,.02f),new Vector2(.97f,.98f),TextAnchor.MiddleCenter);caption.fontStyle=FontStyle.Bold;caption.resizeTextForBestFit=true;caption.resizeTextMaxSize=23;caption.resizeTextMinSize=13;
            b.onClick.AddListener(()=>{if(!busy)act();});return b;
        }
        InputField Field(Transform parent,string hint,Vector2 min,Vector2 max,InputField.ContentType type=InputField.ContentType.Standard){
            var r=Block(parent,hint,min,max,Navy);Round(r);var field=r.gameObject.AddComponent<InputField>();field.targetGraphic=r.GetComponent<Image>();
            var content=Label(r,"",24,White,new Vector2(.035f,0),new Vector2(.965f,1));content.supportRichText=false;
            var placeholder=Label(r,hint,24,Muted,new Vector2(.035f,0),new Vector2(.965f,1));field.textComponent=content;field.placeholder=placeholder;field.contentType=type;field.characterLimit=type==InputField.ContentType.Password?128:254;return field;
        }
        static readonly Dictionary<string,string> English=new Dictionary<string,string>{
            {"Karibu Arena","Welcome to Arena"},{"Ingia au tengeneza akaunti.","Sign in or create an account."},{"Jina la mchezaji (new account)","Player nickname (new account)"},
            {"Seva salama ya AKILI ARENA","Secure AKILI ARENA server"},{"Ingia","Sign in"},{"Jisajili","Register"},
            {"Chagua mashindano","Choose your competition"},{"Wachezaji halisi • live • AC Coins","Real players • live • virtual AC Coins"},
            {"4–8 wachezaji\nChagua alama sahihi, kisha boost.","4–8 players\nMatch the correct symbol, then boost."},
            {"1v1 • raundi 3\nBlock, dodge na counter.","1v1 • 3 rounds\nBlock, dodge and counter."},
            {"4–8 wachezaji\nFuata rhythm na stamina.","4–8 players\nFollow rhythm and manage stamina."},
            {"Ligi","Leagues"},{"Akaunti","Account"},{"Usalama wa akaunti","Account security"},{"Kubadilisha password kutafunga session zote za zamani.","Changing your password closes all previous sessions."},
            {"Password ya sasa","Current password"},{"Password mpya (12+)","New password (12+)"},{"Badilisha password","Change password"},{"Rudi","Back"},{"Ondoka","Sign out"},
            {"Ondoka kwenye lobby","Leave lobby"},{"Acha","Leave"},{"Ukiondoka mechi ikiendelea, entry coins hazitarudishwa.","Leaving an active match forfeits the entry coins."},
            {"Mechi ya kirafiki: ukiondoka, hutapata nafasi kwenye matokeo.","Friendly match: leaving forfeits your result."},{"Rudi mchezoni","Return to match"},{"Thibitisha kuondoka","Confirm leave"},
            {"Matokeo ya mashindano","Competition results"},{"Rudi Arena","Return to Arena"},{"Nunua","Buy"},{"Vaa","Equip"},{"Ligi za AKILI ARENA","AKILI ARENA leagues"},
            {"Inapakia...","Loading..."},{"Hakuna ligi kwa sasa.","No leagues right now."},{"Chagua ligi iliyo wazi.","Choose an open league."},
            {"Msimbo wa kurejesha","Recovery code"},{"Tengeneza msimbo","Generate code"},{"Futa akaunti","Delete account"},{"Akaunti mtandaoni","Account centre"},{"Umesahau password?","Forgot password?"},
            {"Hifadhi msimbo wako kwa faragha. Utatumika mara moja.","Save your code privately. It can be used only once."},{"Nakili msimbo","Copy code"},
            {"Thibitisha email","Verify email"},{"Weka msimbo uliotumwa kwenye email yako.","Enter the code sent to your email."},{"Msimbo wa uthibitishaji","Verification code"},{"Thibitisha","Verify"},
            {"Andika DELETE kuthibitisha","Type DELETE to confirm"},{"Kufuta akaunti kutaondoa coins na taarifa zako. Malipo yaliyopo yanahitaji mapitio.","Deletion removes coins and account data. Existing payment records require review."},
            {"Hakuna msimbo bado.","No code generated yet."},{"Mtandao unasubiri","Waiting for network"},{"Weka HTTPS server URL halali.","Enter a valid HTTPS server URL."},
            {"Password iwe na angalau herufi 12.","Password must contain at least 12 characters."},{"Akaunti ya admin hutumia dashboard.","Admins use the web dashboard."},
            {"Subiri nafasi sahihi.","Wait for the correct opportunity."},{"Password imebadilishwa; session za zamani zimefungwa.","Password changed; previous sessions closed."},
            {"Weka password mpya tofauti yenye herufi 12 au zaidi.","Choose a different password of at least 12 characters."},{"Jibu la server halikuweza kusomwa.","Could not read server response."},
            {"Mtandao haupatikani. Jaribu tena.","Network unavailable. Try again."},{"Ingia kwanza.","Sign in first."},{"Coins hazitoshi.","Not enough coins."},
            {"Lenga ","Target "},{"Subiri gate inayofuata","Wait for the next gate"},{"Hatua inayofuata: ","Next step: "},{"COUNTER sasa!","COUNTER now!"},{"Pumzika","Rest"},{"Soma mpinzani; block na counter.","Read your opponent; block and counter."},
            {"wachezaji","players"},{"Kuanzia: ","Starting in: "},{"Inasubiri wachezaji ","Waiting for players "},{"Chaguo ","Choice "},
            {"Kirafiki • bila coins","Friendly • no coins"},{"Msimbo umenakiliwa.","Code copied."},{"Akaunti imefutwa.","Account deleted."},{"Ombi la kufuta linahitaji mapitio ya malipo.","Deletion request is pending financial review."}
        };
        string T(string text){return english&&text!=null&&English.TryGetValue(text,out string translated)?translated:text;}
        void ToggleLanguage(){english=!english;PlayerPrefs.SetString("ArenaLanguage",english?"en":"sw");PlayerPrefs.Save();Render(screen);}
        void OpenAccountCentre()=>OpenAccountPage("");
        void OpenRecoveryPage()=>OpenAccountPage("#recover");
        void OpenHelpPage()=>OpenAccountPage("#help");
        void OpenAccountPage(string anchor){var target=string.IsNullOrEmpty(ArenaConfig.Endpoint)?(screen=="login"&&urlInput!=null?urlInput.text.Trim().TrimEnd('/'):endpoint):ArenaConfig.Endpoint;
            if(!ArenaConfig.IsAllowed(target)){error="Weka HTTPS server URL halali.";uiDirty=true;return;}Application.OpenURL(target+"/account.html"+anchor);
        }
        void OnApplicationPause(bool paused){appPaused=paused;if(paused){requestFence.Mutation();ResetArcadeInput();sportFeedback.Reset();StopSportEffects();}if(!paused){requestFence.Mutation();nextPoll=0;lastSuccess=-1000;uiDirty=true;}}
        void Clear() {foreach(Transform child in root){child.gameObject.SetActive(false);Destroy(child.gameObject);} }
        void Render(string page) {
            ResetArcadeInput();
            if(page!="recovery")recoverySecret=null;if(page!="login")registering=false;screen=page;Clear();leagueJoinButtons.Clear();buyButtons.Clear();equipButtons.Clear();onlineTiles.Clear();privateHome=null;privateCopy=null;privateJoinButton=null;privateCreateButtons.Clear();sportControls.Clear();sportHealth=null;sportStamina=null;sportFocus=null;sportVitalText=null;wallet=null;status=null;scoreboard=null;challenger=null;
            bool match=page=="match";world.SetVisible(match);if(!match){sportFeedback.Reset();StopSportEffects();}
            Application.targetFrameRate=ecoGraphics?30:60;world.SetArcadePerformance(ecoGraphics);
            Screen.sleepTimeout=match||page=="lobby"?SleepTimeout.NeverSleep:SleepTimeout.SystemSetting;
            if(page=="login")receivedAt=0;
            var bg=Block(root,"Backdrop",Vector2.zero,Vector2.one,match?new Color(0,0,0,0):Navy);bg.GetComponent<Image>().raycastTarget=false;
            top=Block(root,"Top bar",new Vector2(0,.875f),Vector2.one,Panel);
            Label(top,"AKILI ARENA",32,Accent,new Vector2(.035f,0),new Vector2(.35f,1));
            if(page=="login"||page=="home"){
                Btn(top,english?"SW":"EN",new Vector2(.35f,.15f),new Vector2(.42f,.85f),ToggleLanguage);
                Btn(top,Local("Mipangilio","Settings"),new Vector2(.43f,.15f),new Vector2(.56f,.85f),()=>{settingsBack=page;Render("settings");});
            }
            wallet=Label(top,page=="login"?"v"+Application.version:"",23,Gold,new Vector2(.58f,0),new Vector2(.97f,1),TextAnchor.MiddleRight);
            status=Label(root,error,20,Muted,new Vector2(.035f,.01f),new Vector2(.965f,.07f),TextAnchor.MiddleCenter);
            wallet.resizeTextForBestFit=true;wallet.resizeTextMinSize=14;wallet.resizeTextMaxSize=23;
            status.resizeTextForBestFit=true;status.resizeTextMinSize=13;status.resizeTextMaxSize=20;
            if(page=="settings"){RenderSettingsPage();}
            else if(page=="guide"){Guide();}
            else if(page=="practice"){SoloMenu();}
            else if(page=="raceSetup"){RenderRaceSetup();}
            else if(page=="sportSetup"){RenderSportSetup();}
            else if(page=="onlineRaceSetup"){RenderRaceSetup(true);}
            else if(page=="privateRooms"){RenderPrivateRooms();}
            else if(page=="login"){
                AccessPanel();
            }else if(page=="verify"){
                body=Block(root,"Verify email",new Vector2(.22f,.16f),new Vector2(.78f,.83f),Panel);
                Label(body,"Thibitisha email",34,White,new Vector2(.06f,.80f),new Vector2(.94f,.98f));Label(body,"Weka msimbo uliotumwa kwenye email yako.",21,Muted,new Vector2(.06f,.64f),new Vector2(.94f,.80f));
                inviteInput=Field(body,"Msimbo wa uthibitishaji",new Vector2(.06f,.42f),new Vector2(.94f,.59f),InputField.ContentType.Password);
                Btn(body,"Thibitisha",new Vector2(.06f,.22f),new Vector2(.94f,.37f),VerifyEmail,true);
                Btn(body,"Rudi",new Vector2(.20f,.04f),new Vector2(.80f,.17f),()=>{registrationId=null;Render("login");});
            }else if(page=="home"){
                privateHome=Btn(root,Local("Chumba binafsi","Private room"),new Vector2(.37f,.715f),new Vector2(.55f,.85f),()=>Render("privateRooms"));
                privateHome.gameObject.SetActive(state?.features?.privateRooms==true);
                Btn(root,Local("Jinsi ya kucheza","How to play"),new Vector2(.57f,.715f),new Vector2(.72f,.85f),()=>Render("guide"));
                Btn(root,Local("MAZOEZI • Bure","PRACTICE • Free"),new Vector2(.735f,.715f),new Vector2(.96f,.85f),OpenPractice,true);
                Strong(root,T("Chagua mashindano"),36,White,new Vector2(.04f,.75f),new Vector2(.35f,.86f));
                Strong(root,Local("Ada hukatwa mechi ikianza","Entry charged at match start"),19,Muted,new Vector2(.04f,.70f),new Vector2(.35f,.75f));
                SportTile("SPEED RACING",Local("4–8 wachezaji • Geuza, gasi, breki, nitro.","4–8 players • Steer, gas, brake, nitro."),"racing",.04f,.32f);
                SportTile("MIND BOXING","1v1 • raundi 3\nBlock, dodge na counter.","boxing",.36f,.64f);
                SportTile("SPRINT BATTLE","4–8 wachezaji\nFuata rhythm na stamina.","sprint",.68f,.96f);
                dailyButton=Btn(root,Local("Zawadi","Daily reward"),new Vector2(.04f,.08f),new Vector2(.21f,.19f),()=>Post("daily","{}"));
                Btn(root,Local("Mitindo","Cosmetics"),new Vector2(.23f,.08f),new Vector2(.40f,.19f),()=>Render("shop"));
                Btn(root,Local("Viwango","Leaderboard"),new Vector2(.42f,.08f),new Vector2(.59f,.19f),()=>{Render("leaderboard");StartCoroutine(LoadRanks());});
                Btn(root,"Ligi",new Vector2(.61f,.08f),new Vector2(.78f,.19f),()=>{leaguePage=0;Render("leagues");StartCoroutine(LoadLeagues());});
                Btn(root,"Akaunti",new Vector2(.80f,.08f),new Vector2(.96f,.19f),()=>Render("account"));
            }else if(page=="account"){
                body=Block(root,"Account",new Vector2(.16f,.13f),new Vector2(.84f,.83f),Panel);
                Label(body,"Usalama wa akaunti",34,White,new Vector2(.05f,.81f),new Vector2(.95f,.98f));
                Label(body,state?.user?.name??"",24,Muted,new Vector2(.05f,.70f),new Vector2(.95f,.81f));
                Btn(body,"Badilisha password",new Vector2(.05f,.51f),new Vector2(.47f,.67f),()=>Render("password"));
                Btn(body,"Msimbo wa kurejesha",new Vector2(.53f,.51f),new Vector2(.95f,.67f),()=>Render("recovery"));
                Btn(body,Local("Msaada / akaunti mtandaoni","Help / online account"),new Vector2(.05f,.32f),new Vector2(.47f,.48f),OpenHelpPage);
                Btn(body,"Futa akaunti",new Vector2(.53f,.32f),new Vector2(.95f,.48f),()=>Render("delete"));
                Btn(body,"Rudi",new Vector2(.05f,.09f),new Vector2(.47f,.24f),()=>Render("home"));
                Btn(body,"Ondoka",new Vector2(.53f,.09f),new Vector2(.95f,.24f),Logout);
            }else if(page=="recovery"){
                body=Block(root,"Recovery",new Vector2(.17f,.13f),new Vector2(.83f,.83f),Panel);
                Label(body,"Msimbo wa kurejesha",34,White,new Vector2(.05f,.84f),new Vector2(.95f,.98f));
                Label(body,"Hifadhi msimbo wako kwa faragha. Utatumika mara moja.",20,Muted,new Vector2(.05f,.69f),new Vector2(.95f,.83f));
                password=Field(body,"Password ya sasa",new Vector2(.05f,.54f),new Vector2(.95f,.67f),InputField.ContentType.Password);
                Btn(body,"Tengeneza msimbo",new Vector2(.05f,.36f),new Vector2(.95f,.51f),GenerateRecovery,true);
                scoreboard=Label(body,recoverySecret??"Hakuna msimbo bado.",22,Gold,new Vector2(.05f,.21f),new Vector2(.95f,.35f),TextAnchor.MiddleCenter);
                Btn(body,"Nakili msimbo",new Vector2(.05f,.04f),new Vector2(.49f,.18f),()=>{if(!string.IsNullOrEmpty(recoverySecret)){GUIUtility.systemCopyBuffer=recoverySecret;error="Msimbo umenakiliwa.";uiDirty=true;}});
                Btn(body,"Rudi",new Vector2(.51f,.04f),new Vector2(.95f,.18f),()=>Render("account"));
            }else if(page=="delete"){
                body=Block(root,"Delete",new Vector2(.17f,.13f),new Vector2(.83f,.83f),Panel);
                Label(body,"Futa akaunti",34,White,new Vector2(.05f,.84f),new Vector2(.95f,.98f));
                Label(body,"Kufuta akaunti kutaondoa coins na taarifa zako. Malipo yaliyopo yanahitaji mapitio.",21,Gold,new Vector2(.05f,.64f),new Vector2(.95f,.83f));
                password=Field(body,"Password ya sasa",new Vector2(.05f,.47f),new Vector2(.95f,.62f),InputField.ContentType.Password);
                inviteInput=Field(body,"Andika DELETE kuthibitisha",new Vector2(.05f,.30f),new Vector2(.95f,.45f));
                Btn(body,"Rudi",new Vector2(.05f,.08f),new Vector2(.48f,.24f),()=>Render("account"));
                Btn(body,"Futa akaunti",new Vector2(.52f,.08f),new Vector2(.95f,.24f),DeletePlayer);
            }else if(page=="password"){
                body=Block(root,"Account security",new Vector2(.22f,.13f),new Vector2(.78f,.83f),Panel);
                Label(body,"Usalama wa akaunti",34,White,new Vector2(.06f,.82f),new Vector2(.94f,.98f));
                Label(body,"Kubadilisha password kutafunga session zote za zamani.",19,Muted,new Vector2(.06f,.68f),new Vector2(.94f,.81f));
                password=Field(body,"Password ya sasa",new Vector2(.06f,.53f),new Vector2(.94f,.66f),InputField.ContentType.Password);
                newPassword=Field(body,"Password mpya (12+)",new Vector2(.06f,.37f),new Vector2(.94f,.50f),InputField.ContentType.Password);
                Btn(body,"Badilisha password",new Vector2(.06f,.20f),new Vector2(.94f,.34f),ChangePassword,true);
                Btn(body,"Rudi",new Vector2(.06f,.04f),new Vector2(.47f,.16f),()=>Render("account"));
                Btn(body,"Ondoka",new Vector2(.53f,.04f),new Vector2(.94f,.16f),Logout);
            }else if(page=="lobby"){
                Label(root,ModeName(state?.room?.mode),38,White,new Vector2(.08f,.73f),new Vector2(.92f,.85f),TextAnchor.MiddleCenter);
                scoreboard=Label(root,"",26,White,new Vector2(.17f,.27f),new Vector2(.83f,.71f),TextAnchor.MiddleCenter);
                if(practice!=null)Btn(root,"Rudi",new Vector2(.30f,.12f),new Vector2(.70f,.24f),ClosePractice);
                else{
                    Btn(root,"Ondoka kwenye lobby",new Vector2(.30f,.12f),new Vector2(.70f,.24f),()=>LeaveRoom(true,false));
                    if(state?.room?.privateRoom==true&&!string.IsNullOrEmpty(state.room.privateInvite))
                        privateCopy=Btn(root,Local("Nakili mwaliko","Copy invitation"),new Vector2(.72f,.12f),new Vector2(.96f,.24f),CopyPrivateInvite,true);
                }
            }else if(page=="match"){
                if(IsArcade){RenderArcadeHud();uiDirty=true;return;}
                var mode=state.room.mode;
                var hud=Block(root,"HUD",new Vector2(.025f,.59f),new Vector2(.30f,.86f),Panel);Round(hud);
                scoreboard=Label(hud,"",19,White,new Vector2(.04f,.04f),new Vector2(.96f,.96f),TextAnchor.UpperLeft);
                if(mode=="boxing"||mode=="sprint")RenderSportVitals();
                bottom=Block(root,"Controls",new Vector2(.04f,.08f),new Vector2(.96f,.27f),new Color32(9,22,36,230));
                challenger=Label(root,"",25,White,new Vector2(.25f,.28f),new Vector2(.75f,.38f),TextAnchor.MiddleCenter);
                challenger.resizeTextForBestFit=true;challenger.resizeTextMinSize=14;challenger.resizeTextMaxSize=25;
                Btn(root,"Acha",new Vector2(.86f,.76f),new Vector2(.98f,.85f),()=>Render("confirmLeave"));
                if(mode=="racing"){
                    for(int i=0;i<3;i++){int choice=i;Btn(bottom,T("Chaguo ")+(i+1),new Vector2(i*.20f,0),new Vector2((i+1)*.20f-.01f,1),()=>{var g=state?.room?.challenge;if(practice!=null){practice.Press("gate",choice);uiDirty=true;}else if(g!=null)Input(JsonUtility.ToJson(new GateAction{action="gate",value=choice,challengeId=g.id,roomId=state.room.id,requestId=Guid.NewGuid().ToString("N")}));});}
                    Btn(bottom,"BOOST",new Vector2(.61f,0),new Vector2(.80f,1),()=>ActionInput("boost"),true);
                    Btn(bottom,"BRAKE",new Vector2(.81f,0),new Vector2(1,1),()=>ActionInput("brake"));
                }else if(mode=="boxing"){
                    string[] acts={"attack","block","dodge","counter","focus"};string[] names={"PUNCH","BLOCK","DODGE","COUNTER","FOCUS"};
                    for(int i=0;i<acts.Length;i++){string action=acts[i];sportControls[action]=Btn(bottom,names[i],new Vector2(i*.20f,0),new Vector2((i+1)*.20f-.01f,1),()=>ActionInput(action),i==0);}
                }else{
                    sportControls["L"]=Btn(bottom,"LEFT",new Vector2(0,0),new Vector2(.32f,1),()=>Step("L"));
                    sportControls["R"]=Btn(bottom,"RIGHT",new Vector2(.34f,0),new Vector2(.66f,1),()=>Step("R"));
                    sportControls["boost"]=Btn(bottom,"BOOST",new Vector2(.68f,0),Vector2.one,()=>ActionInput("boost"),true);
                }
            }else if(page=="confirmLeave"){
                Label(root,practice!=null?Local("Unataka kuacha mazoezi?","Leave practice?"):state?.room?.friendly==true?"Mechi ya kirafiki: ukiondoka, hutapata nafasi kwenye matokeo.":"Ukiondoka mechi ikiendelea, entry coins hazitarudishwa.",27,White,new Vector2(.1f,.48f),new Vector2(.9f,.73f),TextAnchor.MiddleCenter);
                Btn(root,"Rudi mchezoni",new Vector2(.10f,.28f),new Vector2(.48f,.42f),()=>Render("match"),true);
                Btn(root,"Thibitisha kuondoka",new Vector2(.52f,.28f),new Vector2(.90f,.42f),()=>{if(practice!=null)ClosePractice();else{Render("match");LeaveRoom(false,true);}});
            }else if(page=="results"){
                if(practice?.Drive!=null)RecordOfflineBest();
                Label(root,"Matokeo ya mashindano",37,Accent,new Vector2(.07f,.72f),new Vector2(.93f,.84f),TextAnchor.MiddleCenter);
                scoreboard=Label(root,"",27,White,new Vector2(.19f,.25f),new Vector2(.81f,.71f),TextAnchor.MiddleCenter);
                if(practice!=null){
                    Btn(root,Local("Rudia","Replay"),new Vector2(.10f,.10f),new Vector2(.34f,.23f),()=>BeginSolo(state.room.mode),true);
                    Btn(root,Local("Badili mchezo","Choose game"),new Vector2(.37f,.10f),new Vector2(.63f,.23f),()=>{practice=null;state=liveView;Render("practice");});
                    Btn(root,"Rudi",new Vector2(.66f,.10f),new Vector2(.9f,.23f),ClosePractice);
                }else Btn(root,"Rudi Arena",new Vector2(.30f,.10f),new Vector2(.70f,.23f),()=>LeaveRoom(false,false));
            }else if(page=="shop"){
                Label(root,"Cosmetics • AC Coins",35,White,new Vector2(.04f,.73f),new Vector2(.96f,.85f));
                string[] items={"ember","ocean","gold"};string[] names={"Ember Red • 40","Ocean Blue • 40","Champion Gold • 80"};
                for(int i=0;i<3;i++){string item=items[i];float x=.04f+i*.32f;Label(root,names[i],24,White,new Vector2(x,.55f),new Vector2(x+.28f,.68f),TextAnchor.MiddleCenter);
                buyButtons[item]=Btn(root,"Nunua",new Vector2(x,.41f),new Vector2(x+.28f,.53f),()=>Post("buy",JsonUtility.ToJson(new StoreItem{item=item})));
                equipButtons[item]=Btn(root,"Vaa",new Vector2(x,.26f),new Vector2(x+.28f,.38f),()=>Post("equip",JsonUtility.ToJson(new StoreItem{item=item})));}
                UpdateShop();
                Btn(root,"Rudi",new Vector2(.30f,.11f),new Vector2(.70f,.22f),()=>Render("home"));
            }else if(page=="leagues"){
                Label(root,"Ligi za AKILI ARENA",34,White,new Vector2(.08f,.76f),new Vector2(.92f,.85f));
                scoreboard=Label(root,"Inapakia...",23,Muted,new Vector2(.08f,.69f),new Vector2(.92f,.75f));
                Btn(root,"Rudi",new Vector2(.35f,.10f),new Vector2(.65f,.20f),()=>Render("home"));
                Btn(root,Local("NYUMA","PREV"),new Vector2(.08f,.10f),new Vector2(.27f,.20f),()=>{if(leaguePage>0){leaguePage--;Render("leagues");ShowLeaguePage();}});
                Btn(root,Local("MBELE","NEXT"),new Vector2(.73f,.10f),new Vector2(.92f,.20f),()=>{if((leaguePage+1)*4<leagueCache.Length){leaguePage++;Render("leagues");ShowLeaguePage();}});
            }else if(page=="leagueRanks"){
                Label(root,selectedEvent?.title??"League",34,White,new Vector2(.08f,.75f),new Vector2(.92f,.85f),TextAnchor.MiddleCenter);
                scoreboard=Label(root,"Inapakia...",25,White,new Vector2(.16f,.25f),new Vector2(.84f,.71f),TextAnchor.MiddleCenter);
                Btn(root,"Rudi",new Vector2(.30f,.10f),new Vector2(.70f,.22f),()=>{Render("leagues");ShowLeaguePage();});
            }else if(page=="leaderboard"){
                Label(root,Local("Viwango vya jumla","All-time Leaderboard"),34,White,new Vector2(.10f,.74f),new Vector2(.90f,.86f),TextAnchor.MiddleCenter);
                scoreboard=Label(root,Local("Inapakia...","Loading..."),24,White,new Vector2(.16f,.31f),new Vector2(.84f,.72f),TextAnchor.MiddleCenter);
                if(state?.features?.monthlyRanks==true)Btn(root,Local("Mwezi huu (UTC)","This month (UTC)"),new Vector2(.25f,.21f),new Vector2(.75f,.30f),()=>{Render("monthlyRanks");StartCoroutine(LoadMonthlyRanks(scoreboard));});
                Btn(root,Local("Rudi","Back"),new Vector2(.30f,.10f),new Vector2(.70f,.20f),()=>Render("home"));
            }else if(page=="monthlyRanks"){
                Label(root,Local("Viwango vya mwezi","Monthly leaderboard"),34,White,new Vector2(.10f,.74f),new Vector2(.90f,.86f),TextAnchor.MiddleCenter);
                scoreboard=Label(root,Local("Inapakia...","Loading..."),24,White,new Vector2(.09f,.26f),new Vector2(.91f,.73f),TextAnchor.MiddleCenter);
                scoreboard.resizeTextForBestFit=true;scoreboard.resizeTextMinSize=14;scoreboard.resizeTextMaxSize=24;
                Btn(root,Local("Rudi","Back"),new Vector2(.30f,.10f),new Vector2(.70f,.22f),()=>{Render("leaderboard");StartCoroutine(LoadRanks());});
            }
            uiDirty=true;
        }
        string ModeName(string mode)=>mode=="racing"?"Speed Racing":mode=="boxing"?"Mind Boxing":"Sprint Battle";
        void AccessAccount(bool create){
            endpoint=string.IsNullOrEmpty(ArenaConfig.Endpoint)?(urlInput?.text??"").Trim().TrimEnd('/'):ArenaConfig.Endpoint;
            if(!ArenaConfig.IsAllowed(endpoint)){error="Weka HTTPS server URL halali.";uiDirty=true;return;}
            var data=new Access{name=create?nickname.text.Trim():"",email=email.text.Trim(),password=password.text,invite=create&&inviteInput!=null?inviteInput.text.Trim():""};
            uiDirty=true;
            if(create&&!System.Text.RegularExpressions.Regex.IsMatch(data.name,@"^\p{L}[\p{L}\p{N} _.-]{1,23}$")){
                error=Local("Jina lianze kwa herufi na liwe na alama 2 hadi 24.","Use 2–24 characters, starting with a letter.");return;
            }
            if(!System.Text.RegularExpressions.Regex.IsMatch(data.email,@"^[^@\s]+@[^@\s]+\.[^@\s]+$")){
                error=Local("Weka barua pepe sahihi.","Enter a valid email address.");return;
            }
            if(data.password.Length<12){error="Password iwe na angalau herufi 12.";uiDirty=true;return;}
            error="";busy=true;submitLabel.text=Local("Subiri kidogo...","Please wait...");
            StartCoroutine(Request(create?"register":"login",JsonUtility.ToJson(data),result=>{var s=JsonUtility.FromJson<State>(result);if(s!=null&&s.verificationRequired&&!string.IsNullOrEmpty(s.registrationId)){registrationId=s.registrationId;Render("verify");return;}if(s==null||string.IsNullOrEmpty(s.token)){error="Akaunti ya admin hutumia dashboard.";return;}token=s.token;Accept(s);Render("home");if(create){error=Local("Karibu! Hifadhi msimbo kupitia Akaunti ili urejeshe nenosiri.","Welcome! Save a recovery code under Account.");}},()=>{
                busy=false;
                if(screen=="login"&&submitLabel!=null)submitLabel.text=create?Local("Fungua akaunti","Create account"):T("Ingia");
            }));
        }
        void VerifyEmail(){
            if(string.IsNullOrEmpty(registrationId)||inviteInput==null)return;
            var data=new VerifyAccount{registrationId=registrationId,code=inviteInput.text.Trim()};inviteInput.text="";busy=true;
            StartCoroutine(Request("account/verify",JsonUtility.ToJson(data),raw=>{var s=JsonUtility.FromJson<State>(raw);if(s==null||string.IsNullOrEmpty(s.token))throw new Exception("Verification failed");registrationId=null;token=s.token;Accept(s);Render("home");},()=>busy=false));
        }
        void GenerateRecovery(){
            if(password==null)return;var data=new RecoveryGenerate{password=password.text};password.text="";busy=true;
            StartCoroutine(Request("account/recovery/generate",JsonUtility.ToJson(data),raw=>{var result=JsonUtility.FromJson<RecoveryResult>(raw);if(result==null||string.IsNullOrEmpty(result.code))throw new Exception("Invalid recovery response");recoverySecret=result.code;if(screen=="recovery"&&scoreboard!=null)scoreboard.text=recoverySecret;},()=>busy=false));
        }
        void DeletePlayer(){
            if(password==null||inviteInput==null)return;var data=new DeleteAccount{password=password.text,confirmation=inviteInput.text.Trim()};password.text="";inviteInput.text="";
            if(data.confirmation!="DELETE"){error="Andika DELETE kuthibitisha";uiDirty=true;return;}
            busy=true;StartCoroutine(Request("account/delete",JsonUtility.ToJson(data),raw=>{var result=JsonUtility.FromJson<DeleteResult>(raw);if(result==null||(!result.deleted&&!result.review))throw new Exception("Invalid deletion response");ResetSessionFence();token="";state=null;error=result.deleted?"Akaunti imefutwa.":"Ombi la kufuta linahitaji mapitio ya malipo.";Render("login");},()=>busy=false));
        }
        void Accept(State s){if(s?.user==null)throw new Exception("Invalid state");if(state!=null&&s.serverTime<state.serverTime)return;
            // An older poll may arrive after a step acknowledgement.
            if(s.room?.mode=="sprint"&&s.room.id==state?.room?.id&&s.user.id==state.user.id){
                var prior=state.room.players?.FirstOrDefault(p=>p.id==s.user.id);
                var current=s.room.players?.FirstOrDefault(p=>p.id==s.user.id);
                if(prior!=null&&current!=null)current.stepIndex=Math.Max(current.stepIndex,prior.stepIndex);
            }
            if(s.room==null&&s.queueNotice!=null&&s.queueNotice.roomId!=seenQueueNotice){
                seenQueueNotice=s.queueNotice.roomId;receivedAt=Time.unscaledTime+12;
                switch(s.queueNotice.reason){
                    case "idle":error=Local("Umetolewa kwenye foleni kwa kukosa muunganisho. Hakuna AC iliyokatwa. Jiunge tena.","Queue expired after disconnection. No entry AC deducted. Rejoin.");break;
                    case "event_closed":error=Local("Ligi imefungwa kabla ya mechi. Hakuna AC iliyokatwa.","League closed before the match. No entry AC deducted.");break;
                    case "private_closed":error=Local("Chumba binafsi kimefungwa. Hakuna AC iliyokatwa.","Private room closed. No AC deducted.");break;
                    case "private_expired":error=Local("Mwaliko umeisha. Hakuna AC iliyokatwa.","Private invitation expired. No AC deducted.");break;
                    case "balance":error=Local("AC haitoshi kuanza mechi. Hakuna AC iliyokatwa kwenye mechi hii.","Not enough AC to start. No entry AC deducted for this match.");break;
                    default:error=Local("Foleni imefungwa kabla ya mechi. Jiunge tena.","Queue closed before the match. Rejoin.");break;
                }
            }else if(s.room==null&&state?.room!=null&&(state.room.status=="waiting"||state.room.status=="countdown")&&screen=="lobby"&&!busy){
                error=Local("Foleni hii haipatikani tena. Jiunge tena.","This queue is no longer available. Rejoin.");receivedAt=Time.unscaledTime+12;
            }
            state=s;SyncLiveDrive(s);lastSuccess=Time.unscaledTime;uiDirty=true;}
        // Keep targets distinguishable even when the device font lacks a glyph.
        string GateLabel(string symbol){
            if(string.IsNullOrEmpty(symbol)||font.HasCharacter(symbol[0]))return symbol;
            switch(symbol){
                case "△":return english?"Triangle":"Pembetatu";
                case "○":return english?"Circle":"Duara";
                case "□":return english?"Square":"Mraba";
                case "◇":return english?"Diamond":"Almasi";
                case "✦":return english?"Star":"Nyota";
                default:return symbol;
            }
        }
        void Refresh(){
            if(wallet!=null&&practice!=null)wallet.text=Local("MAZOEZI","PRACTICE")+"  •  "+levels[practiceLevel];
            else if(wallet!=null&&state?.user!=null)wallet.text=state.user.name+"  |  "+state.user.coins+" AC  |  "+state.user.league;
            if(status!=null)status.text=T(error);
            if(state==null||(practice==null&&string.IsNullOrEmpty(token)))return;
            var r=state.room;
            string desired=r==null?"home":r.status=="done"?"results":r.status=="active"?"match":"lobby";
            if(screen=="onlineRaceSetup"&&r==null)return;
            if(screen=="privateRooms"&&r==null){if(state.features?.privateRooms!=true){Render("home");return;}RefreshPrivateButtons();return;}
            if(screen=="monthlyRanks"&&r==null&&state.features?.monthlyRanks!=true){Render("leaderboard");StartCoroutine(LoadRanks());return;}
            if(screen=="leagues"&&r==null){UpdateLeagueButtons();return;}
            if(screen=="shop"&&r==null){UpdateShop();return;}
            if(screen=="login"||screen=="settings"&&r==null||screen=="guide"&&r==null||screen=="confirmLeave"&&desired=="match"||r==null&&(screen=="shop"||screen=="leaderboard"||screen=="monthlyRanks"||screen=="leagues"||screen=="leagueRanks"||screen=="account"||screen=="password"||screen=="delete"||screen=="recovery"))return;
            if(screen!=desired){Render(desired);return;}
            if(r==null){
                if(screen=="home"){RefreshOnlineTiles();RefreshPrivateButtons();}
                if(screen=="home"&&dailyButton!=null&&dailyButton.interactable==state.dailyClaimed){
                    dailyButton.interactable=!state.dailyClaimed;
                    dailyButton.GetComponentInChildren<Text>().text=state.dailyClaimed?Local("Umepokea","Claimed"):Local("Zawadi","Daily reward");
                }
                if(screen=="home"&&dailyButton!=null&&state.dailyClaimed&&state.dailyResetAt>0){
                    string next=DateTimeOffset.FromUnixTimeMilliseconds(state.dailyResetAt).ToLocalTime().ToString("HH:mm");
                    dailyButton.GetComponentInChildren<Text>().text=Local("Umepokea • ","Claimed • ")+next;
                }
                return;
            }
            if(r.players==null)return;
            if(scoreboard!=null&&(screen=="results"||screen=="lobby"||screen=="match")){
                scoreboard.resizeTextForBestFit=true;scoreboard.resizeTextMinSize=13;
                scoreboard.resizeTextMaxSize=screen=="match"?19:26;
            }
            if(practice!=null&&screen=="lobby"&&scoreboard!=null){
                scoreboard.resizeTextForBestFit=true;scoreboard.resizeTextMinSize=14;scoreboard.resizeTextMaxSize=26;
                scoreboard.text=Local("Jitayarishe","Get ready")+"  •  "+levels[practiceLevel]+"\n\n"+((r.startAt-state.serverTime+999)/1000)+"\n\n"+(r.mode=="racing"?Local("Shikilia GASI. Geuza kushoto/kulia kupitia njia yenye alama lengwa. Ukijaza NITRO tumia kuongeza kasi.","Hold GAS. Steer through the lane with the target symbol. Use NITRO when full."):
                        r.mode=="sprint"?Local("L ni LEFT, R ni RIGHT. Fuata hatua kwa kasi.","Tap LEFT for L and RIGHT for R. Follow the pattern."):
                        Local("Zuia ngumi kwa BLOCK, kisha jibu kwa COUNTER.","BLOCK a punch, then tap COUNTER."));return;
            }
            if(practice!=null&&screen=="results"&&scoreboard!=null&&r.results!=null){
                if(IsArcade){
                    var car=practice.Drive.Cars[0];int best=PlayerPrefs.GetInt(RaceBestKey(),0);
                    scoreboard.text=TrackTitle()+" • "+(car.Finished?FormatRaceTime(car.FinishMs):"DNF")+" • "+(best>0?Local("REKODI ","BEST ")+FormatRaceTime(best):"")+
                        "\n"+string.Join("\n",r.results.Select((p,i)=>"#"+p.rank+"  "+p.name+"  •  "+p.correct+"/"+ArcadeRaceDrive.GateCount+Local(" sahihi"," correct")))+
                        "\n"+Local("Rekodi hii ni ya kifaa hiki tu; coins na LP hazijabadilika.","Local device record only; coins and LP unchanged.");return;
                }
                scoreboard.text=string.Join("\n",r.results.Select(p=>{
                    var athlete=r.players.First(x=>x.id==p.id);
                    return "#"+p.rank+"  "+p.name+"   "+(r.mode=="boxing"?p.score+Local(" pointi • "," pts • ")+athlete.health+" HP":Mathf.RoundToInt(athlete.progress)+"m • "+athlete.correct+Local(" sahihi"," correct")+" / "+athlete.wrong+Local(" makosa"," misses")+(athlete.finished?"":" • DNF"))+(!p.eligible?Local(" • HAKUSHIRIKI"," • INACTIVE"):"");
                }))+"\n"+Local("Coins na LP hazijabadilika.","Coins and LP unchanged.");return;
            }
            if(screen=="lobby"&&scoreboard!=null){
                int need=Math.Max(0,r.min-r.players.Length);
                string wait=need==0?Local("Tunajiandaa","Getting ready"):Local("Wanaohitajika zaidi • ","Still needed • ")+need;
                string clock=r.status=="countdown"?T("Kuanzia: ")+Math.Max(0,(r.startAt-state.serverTime+999)/1000)+"s":wait;
                scoreboard.text=r.players.Length+" / "+r.max+" "+T("wachezaji")+"   •   "+clock+"\n"+
                    (r.privateRoom?Local("Binafsi • bila AC/XP/LP","Private • no AC/XP/LP"):r.friendly?T("Kirafiki • bila coins"):Local("10 AC mechi ikianza","10 AC at match start"))+"\n\n"+
                    string.Join("  •  ",r.players.Select(p=>p.name))+"\n\n"+Tip(r.mode);
                if(r.privateRoom&&!string.IsNullOrEmpty(r.privateInvite))scoreboard.text+="\n"+Local("Mwaliko: nakili na mpe rafiki. Unaisha baada ya ","Invitation: copy and share with a friend. Expires in ")+Math.Max(0,(r.privateExpiresAt-state.serverTime+999)/1000)+"s";
                if(privateCopy!=null)privateCopy.interactable=OnlineFresh&&!string.IsNullOrEmpty(r.privateInvite)&&state.serverTime<r.privateExpiresAt;
            }
            if(screen=="results"&&scoreboard!=null&&r.results!=null&&r.ruleset=="arcade-v2"){scoreboard.text=string.Join("\n",r.results.Select(p=>"#"+p.rank+"  "+p.name+" • "+p.correct+"/"+ArcadeRaceDrive.GateCount+" • +"+p.reward+" AC"));return;}
            if(screen=="results"&&scoreboard!=null&&r.results!=null)scoreboard.text=string.Join("\n",r.results.Select(p=>"#"+p.rank+"   "+p.name+"   +"+p.reward+" AC"+(p.forfeit?"  (forfeit)":!p.eligible?"  (inactive)":"")));
            if(screen=="match"){
                var self=r.players.FirstOrDefault(p=>p.id==state.user.id);
                if(self==null)return;
                world.Apply(r,state.user.id,ActiveDrive);
                UpdateSportFeedback(r,self);
                if(IsArcade){RefreshArcadeHud();return;}
                UpdateSportControls(r,self);
                if(scoreboard!=null)scoreboard.text=ModeName(r.mode)+"\n"+(self.forfeit?Local("UMEACHA\n","FORFEIT\n"):"")+Local("Umakini ","Focus ")+self.focus+"%  |  "+Local("Nguvu ","Stamina ")+self.stamina+"%\n"+(r.mode=="boxing"?Local("Afya ","Health ")+self.health+"%  |  R"+r.round+" "+(r.phase=="rest"?Local("Pumzika","Rest"):Local("Pigana","Fight")):Local("Umbali ","Distance ")+Mathf.RoundToInt(self.progress)+" / "+r.distance+"m")+"\n"+string.Join("\n",r.players.OrderByDescending(p=>r.mode=="boxing"?p.score:p.progress).Take(6).Select(p=>p.name+"  "+(r.mode=="boxing"?p.score:p.progress).ToString("0")));
                if(challenger!=null){
                    if(r.mode=="racing"&&r.challenge!=null&&r.challenge.choices?.Length==3){var g=r.challenge;challenger.text=g.expires>state.serverTime&&self.gateAnswered!=g.id?T("Lenga ")+GateLabel(g.target)+"     1: "+GateLabel(g.choices[0])+"   2: "+GateLabel(g.choices[1])+"   3: "+GateLabel(g.choices[2]):T("Subiri gate inayofuata");}
                    else if(r.mode=="sprint"&&r.pattern?.Length>0){
                        string[] upcoming=Enumerable.Range(0,4).Select(i=>r.pattern[(self.stepIndex+i)%r.pattern.Length]).ToArray();
                        challenger.text=Local("SASA: ","NOW: ")+(upcoming[0]=="L"?"LEFT":"RIGHT")+"  •  "+Local("ZINAZOFUATA: ","NEXT: ")+string.Join("  ",upcoming.Skip(1));
                    }
                    else if(r.mode=="boxing"&&r.players.Length==2){
                        var other=r.players[0].id==self.id?r.players[1]:r.players[0];
                        challenger.text=(practice!=null?"BOT  ":Local("Mpinzani  ","Opponent  "))+other.health+" HP  •  "+(r.phase=="rest"?T("Pumzika"):self.counter?T("COUNTER sasa!"):other.block?"BLOCK":other.dodge?"DODGE":Local("Ngumi","Fight"))+"  "+((r.roundEnds-state.serverTime+999)/1000)+"s";
                    }
                    else challenger.text=self.counter?T("COUNTER sasa!"):r.phase=="rest"?T("Pumzika"):T("Soma mpinzani; block na counter.");
                    if(practice!=null&&(r.mode=="boxing"||r.mode=="sprint"))challenger.text+="\n"+SportGuide(r,self);
                }
            }
        }
        IEnumerator Poll(){polling=true;int lease=requestFence.Snapshot;yield return Request("state",null,result=>Accept(JsonUtility.FromJson<State>(result)),()=>polling=false,lease);}
        [Serializable] class ExitMatch { public string roomId; public bool waitingOnly,detach; }
        void LeaveRoom(bool waitingOnly,bool detach){
            if(state?.room==null)return;
            Post("leave",JsonUtility.ToJson(new ExitMatch{roomId=state.room.id,waitingOnly=waitingOnly,detach=detach}));
        }
        void Post(string path,string body){if(path!="leave"&&!OnlineFresh){error=Local("Subiri muunganisho uthibitishwe.","Wait for the connection to be confirmed.");uiDirty=true;return;}requestFence.Mutation();busy=true;StartCoroutine(Request(path,body,result=>Accept(JsonUtility.FromJson<State>(result)),()=>busy=false));}
        void ActionInput(string action){if(practice!=null){practice.Press(action);uiDirty=true;return;}if(state?.room==null)return;Input(JsonUtility.ToJson(new InputAction{action=action,roomId=state.room.id,requestId=Guid.NewGuid().ToString("N")}));}
        void Step(string v){if(practice!=null){practice.Press(v);uiDirty=true;return;}if(state?.room==null)return;Input(JsonUtility.ToJson(new StepAction{action="step",value=v,roomId=state.room.id,requestId=Guid.NewGuid().ToString("N")}));}
        void Input(string json){
            if(inputPending||state?.room?.status!="active"||!OnlineFresh)return;
            inputPending=true;StartCoroutine(Request("input",json,raw=>{var result=JsonUtility.FromJson<InputResult>(raw);if(result==null)return;
                var room=state?.room;
                if(room!=null&&room.id==result.roomId&&room.mode=="sprint"&&room.status=="active"){
                    var runner=room.players?.FirstOrDefault(p=>p.id==state.user.id);
                    if(runner!=null)runner.stepIndex=Math.Max(runner.stepIndex,result.stepIndex);
                }
                if(!result.accepted)error=english?"Wait for the right moment.":"Subiri nafasi sahihi.";},()=>inputPending=false));
        }
        void ChangePassword(){
            if(password==null||newPassword==null)return;
            var data=new PasswordChange{currentPassword=password.text,newPassword=newPassword.text};
            if(data.currentPassword.Length<12||data.newPassword.Length<12||data.currentPassword==data.newPassword){error="Weka password mpya tofauti yenye herufi 12 au zaidi.";uiDirty=true;return;}
            password.text="";newPassword.text="";busy=true;
            StartCoroutine(Request("account/password",JsonUtility.ToJson(data),raw=>{
                var result=JsonUtility.FromJson<PasswordResult>(raw);
                if(result==null||!result.ok||string.IsNullOrEmpty(result.token))throw new Exception("Invalid password result");
                requestFence.Mutation();token=result.token;error="Password imebadilishwa; session za zamani zimefungwa.";nextPoll=0;
            },()=>busy=false));
        }
        IEnumerator LoadLeagues(){yield return Request("leagues",null,raw=>{
            var leagues=JsonUtility.FromJson<Leagues>(raw);if(screen!="leagues")return;leagueCache=leagues?.events??Array.Empty<LeagueEvent>();ShowLeaguePage();
        },()=>{});}
        void ShowLeaguePage(){
            if(screen!="leagues"||scoreboard==null)return;scoreboard.text=leagueCache.Length==0?T("Hakuna ligi kwa sasa."):T("Chagua ligi iliyo wazi.")+"   "+(leaguePage+1)+"/"+Math.Max(1,(leagueCache.Length+3)/4);
            var events=leagueCache.Skip(leaguePage*4).Take(4).ToArray();
            for(int i=0;i<events.Length;i++){var e=events[i];float y=.57f-i*.105f;var when=DateTimeOffset.FromUnixTimeMilliseconds(e.opens).ToLocalTime().ToString("dd MMM HH:mm");
                Label(root,e.title+"  •  "+ModeName(e.mode)+"  •  "+when+(e.friendly!=0?"  •  "+T("Kirafiki • bila coins"):""),19,White,new Vector2(.06f,y),new Vector2(.65f,y+.09f));
                var button=Btn(root,e.friendly!=0?Local("BURE","FREE"):"10 AC",new Vector2(.67f,y),new Vector2(.80f,y+.09f),()=>Post("join",JsonUtility.ToJson(new Join{mode=e.mode,eventId=e.id})),true);
                leagueJoinButtons[button]=e;
                Btn(root,"RANK",new Vector2(.82f,y),new Vector2(.95f,y+.09f),()=>{selectedEvent=e;Render("leagueRanks");StartCoroutine(LoadEventRanks(e));});
            }
            UpdateLeagueButtons();
        }
        void UpdateLeagueButtons(){foreach(var pair in leagueJoinButtons)if(pair.Key!=null)pair.Key.interactable=state!=null&&state.serverTime>=pair.Value.opens&&state.serverTime<pair.Value.closes;}
        void UpdateShop(){
            var owned=state?.inventory??Array.Empty<string>();
            foreach(var pair in buyButtons){if(pair.Value==null)continue;bool has=owned.Contains(pair.Key);pair.Value.interactable=!has;pair.Value.GetComponentInChildren<Text>().text=has?Local("Unamiliki","Owned"):T("Nunua");}
            foreach(var pair in equipButtons){if(pair.Value==null)continue;bool has=owned.Contains(pair.Key),equipped=state?.user?.skin==pair.Key;pair.Value.interactable=has&&!equipped;pair.Value.GetComponentInChildren<Text>().text=equipped?Local("Umevaa","Equipped"):T("Vaa");}
        }
        IEnumerator LoadEventRanks(LeagueEvent e){yield return Request("league-ranks?id="+UnityWebRequest.EscapeURL(e.id),null,raw=>{
            var ranks=JsonUtility.FromJson<Rankings>(raw);if(screen=="leagueRanks"&&selectedEvent?.id==e.id&&scoreboard!=null)scoreboard.text=string.Join("\n",(ranks?.players??Array.Empty<Profile>()).Take(8).Select((p,i)=>"#"+(i+1)+"  "+p.name+"   "+p.lp+" pts"));
        },()=>{});}
        IEnumerator LoadMonthlyRanks(Text target){
            bool loaded=false;
            yield return Request("monthly-ranks",null,raw=>{
                var ranks=JsonUtility.FromJson<MonthlyRanks>(raw);
                if(screen!="monthlyRanks"||scoreboard!=target||target==null)return;
                if(ranks==null||ranks.basis!="match-start-utc"||string.IsNullOrEmpty(ranks.period)||ranks.players==null)return;
                target.text=ranks.period+" UTC\n"+Local("Mechi kwa muda wa kuanza; LP pekee","By match start time; LP only")+"\n\n"+
                    (ranks.players.Length==0?Local("Hakuna alama zilizothibitishwa bado.","No confirmed points yet."):string.Join("\n",ranks.players.Take(8).Select(p=>"#"+p.rank+"  "+p.name+"  "+p.lp+" LP")));
                loaded=true;
            },()=>{if(!loaded&&screen=="monthlyRanks"&&target!=null&&scoreboard==target)target.text=Local("Viwango havipatikani. Rudi ujaribu tena.","Rankings unavailable. Go back and retry.");});
        }
        IEnumerator LoadRanks(){
            var target=scoreboard;bool loaded=false;
            yield return Request("leaderboard",null,raw=>{
                var ranks=JsonUtility.FromJson<Rankings>(raw);
                if(screen!="leaderboard"||target==null||target!=scoreboard||ranks?.players==null)return;
                target.text=ranks.players.Length==0?Local("Hakuna viwango bado.","No rankings yet."):string.Join("\n",ranks.players.Take(8).Select((p,i)=>"#"+(i+1)+"  "+p.name+"   "+p.lp+" LP"));
                loaded=true;
            },()=>{if(!loaded&&screen=="leaderboard"&&target!=null&&scoreboard==target)target.text=Local("Viwango havipatikani. Rudi ujaribu tena.","Rankings unavailable. Go back and retry.");});
        }
        void Logout(){
            var oldToken=token;var oldEndpoint=endpoint;
            ResetSessionFence();token="";state=null;liveDrive=null;liveDriveRoom="";nextPoll=0;error=Local("Umetoka kwenye kifaa hiki.","Signed out on this device.");Render("login");
            if(!string.IsNullOrEmpty(oldToken))StartCoroutine(RevokePreviousSession(oldEndpoint,oldToken,requestFence.Session));
        }
        IEnumerator RevokePreviousSession(string origin,string oldToken,int epoch){
            using(var req=new UnityWebRequest(origin+"/api/logout","POST")){
                req.downloadHandler=new DownloadHandlerBuffer();req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes("{}"));
                req.timeout=5;req.redirectLimit=0;req.SetRequestHeader("Content-Type","application/json");req.SetRequestHeader("Authorization","Bearer "+oldToken);
                yield return req.SendWebRequest();
                if(requestFence.IsSession(epoch)&&string.IsNullOrEmpty(token)&&req.result!=UnityWebRequest.Result.Success){
                    error=Local("Umetoka kwenye kifaa hiki. Seva haijathibitisha kufunga session ya zamani.","Signed out on this device. Server revocation was not confirmed.");uiDirty=true;
                }
            }
        }
        IEnumerator Request(string path,string data,Action<string> done,Action always,int snapshotLease=-1){
            int epoch=requestFence.Session;var requestToken=token;var requestEndpoint=endpoint;
            using(var req=new UnityWebRequest(requestEndpoint+"/api/"+path,data==null?"GET":"POST")){
                req.downloadHandler=new DownloadHandlerBuffer();req.timeout=path=="input"?3:path=="state"?6:25;req.redirectLimit=0;
                if(data!=null){req.uploadHandler=new UploadHandlerRaw(Encoding.UTF8.GetBytes(data));req.SetRequestHeader("Content-Type","application/json");}
                if(!string.IsNullOrEmpty(requestToken))req.SetRequestHeader("Authorization","Bearer "+requestToken);
                yield return req.SendWebRequest();
                try{if(!requestFence.IsSession(epoch)||requestToken!=token||requestEndpoint!=endpoint||snapshotLease>=0&&!requestFence.IsSnapshot(epoch,snapshotLease)){}else if(req.result==UnityWebRequest.Result.Success){if(path!="state"||networkIssue)error="";networkIssue=false;done(req.downloadHandler.text);}else if(req.result==UnityWebRequest.Result.ConnectionError){
                    networkIssue=true;error=english?"Connection lost. Check your network.":"Muunganisho umekatika. Angalia mtandao.";
                    if(path=="state")nextPoll=Time.unscaledTime+1;
                 }else {
                    Failure fail=null;try{fail=JsonUtility.FromJson<Failure>(req.downloadHandler.text);}catch{}
                    error=ArenaAccessPolicy.Message(path,req.responseCode,fail?.error,english);if(path=="state")networkIssue=true;
                    if(req.responseCode==401&&!string.IsNullOrEmpty(token)){ResetSessionFence();token="";state=null;liveDrive=null;liveDriveRoom="";Render("login");}
                }}
                catch(Exception){if(requestFence.IsSession(epoch)){if(path=="state")networkIssue=true;error=Local("Jibu la seva halikuweza kusomwa.","Could not read the server response.");}}
                finally{if(requestFence.IsSession(epoch)){if(!string.IsNullOrEmpty(error)&&path!="state")receivedAt=Time.unscaledTime+6;uiDirty=true;always();}}
            }
        }
    }
}
