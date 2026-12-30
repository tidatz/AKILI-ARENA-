using System;
using System.Linq;
using AkiliArena;

static class Program {
    static int checks;
    static void Assert(bool ok,string name){if(!ok)throw new Exception(name);checks++;Console.WriteLine("PASS "+name);}
    static void Steps(ArcadeRaceDrive d,int ticks){for(int i=0;i<ticks;i++)d.Step50ms();}
    static void DriveToTarget(ArcadeRaceDrive d){
        var car=d.Cars[0];
        int next=Math.Min(car.Passed,ArcadeRaceDrive.GateCount-1);
        float target=ArcadeRaceDrive.Lane(d.Gates[next].Target);
        d.Throttle=1;d.Steering=ArcadeRaceDrive.Clamp((target-car.Offset)*.75f-car.LateralSpeed*.18f,-1,1);
        if(car.Focus>=100)d.Boost();
    }
    static void Main(){
        var d=new ArcadeRaceDrive(1,26);
        Steps(d,60);Assert(d.Cars[0].Progress==0,"No gas: player stays stationary");
        Assert(d.Cars.Skip(1).All(p=>p.Progress>0),"Opponents drive independently");
        d.Boost();Steps(d,1);Assert(!d.Cars[0].Boosting,"Nitro locked without earned focus");
        d.Throttle=1;Steps(d,50);var speed=d.Cars[0].Speed;
        Assert(speed>20&&d.Cars[0].Progress>0,"Gas accelerates and advances player");
        var shift=d.Cars[0].Offset;d.Steering=1;Steps(d,12);
        Assert(d.Cars[0].Offset>shift+1,"Steering moves player laterally");
        d.Throttle=0;d.Brake=1;Steps(d,30);Assert(d.Cars[0].Speed<speed*.5,"Brake reduces speed");
        d.ClearControls();Assert(d.Throttle==0&&d.Brake==0&&d.Steering==0,"Input release clears all controls");
        d=new ArcadeRaceDrive(0,17);d.Throttle=1;d.Steering=-1;Steps(d,220);
        Assert(d.Cars[0].OffRoad&&Math.Abs(d.Cars[0].Offset)<=ArcadeRaceDrive.HalfRoad+1.3f,"Road edge bounded and penalized");
        // Verify a deliberately missed gate is processed once and penalized.
        d=new ArcadeRaceDrive(0,2);d.Throttle=1;
        while(d.Cars[0].Passed==0){var c=d.Cars[0];float target=ArcadeRaceDrive.Lane((d.Gates[0].Target+1)%3);
            d.Steering=ArcadeRaceDrive.Clamp((target-c.Offset)*.75f-c.LateralSpeed*.18f,-1,1);d.Step50ms();}
        Assert(d.Cars[0].Wrong==1&&d.Cars[0].Correct==0,"Wrong gate is counted once, no nitro earned");
        d.ClearControls();Steps(d,4);Assert(d.Cars[0].Wrong==1,"Gate cannot be repeated");
        var collision=new ArcadeRaceDrive(1,3);
        collision.Cars[0].Progress=12;collision.Cars[0].Offset=0;collision.Cars[0].Speed=25;
        collision.Cars[1].Progress=15;collision.Cars[1].Offset=0;collision.Cars[1].Speed=15;
        collision.Step50ms();Assert(collision.Cars[0].ContactSeconds>0&&collision.Cars[0].Speed<25,"Rear contact slows car rather than passing through");
        Assert(Enumerable.Range(1,8).Any(i=>Math.Abs(ArcadeRaceDrive.Center(i*100,0)-ArcadeRaceDrive.Center(i*100,1))>4),"Circuit geometry is distinct");
        // Drive 4 levels using actual continuous inputs; verify earned nitro and completion.
        for(int track=0;track<2;track++)for(int level=0;level<4;level++){
            var session=new PracticeSession("racing",level,true,7331+track*173+level,track);
            var race=session.Drive;bool boosted=false;
            for(int tick=0;tick<2100&&session.view.room.status!="done";tick++){
                DriveToTarget(race);session.Advance(.05f);boosted|=race.Cars[0].Boosting;
            }
            var r=session.view.room;
            Assert(r.status=="done"&&race.Cars[0].Finished&&r.results.Length==4,"Track "+track+" level "+level+" completes race");
            Assert(race.Cars[0].Correct==ArcadeRaceDrive.GateCount&&race.Cars[0].Wrong==0&&boosted,"Track "+track+" level "+level+" all gates and earned nitro");
            Assert(r.results.All(x=>x.reward==0)&&session.view.user.coins==0&&session.view.user.lp==0&&session.view.user.xp==0,"Track "+track+" level "+level+" no online economy rewards");
        }
        d=new ArcadeRaceDrive(0,6);Steps(d,1900);Assert(d.Done&&!d.Cars[0].Finished,"Idle race terminates without fake finish");
        var a=new ArcadeRaceDrive(2,42);var b=new ArcadeRaceDrive(2,42);
        for(int i=0;i<900;i++){DriveToTarget(a);DriveToTarget(b);a.Step50ms();b.Step50ms();}
        Assert(a.Cars.Zip(b.Cars,(x,y)=>x.Progress==y.Progress&&x.Offset==y.Offset&&x.Correct==y.Correct&&x.FinishMs==y.FinishMs).All(x=>x),"Same inputs and seed give same results");
        // Regression: existing other two offline sports must still finish and have no rewards.
        foreach(string mode in new[]{"boxing","sprint"})for(int level=0;level<4;level++){
            var session=new PracticeSession(mode,level,true,500+level);var r=session.view.room;var self=r.players[0];
            for(int tick=0;tick<3600&&r.status!="done";tick++){
                session.Advance(.05f);if(r.status!="active")continue;
                if(mode=="sprint")session.Press(r.pattern[self.stepIndex%r.pattern.Length]);else if(tick%12==0)session.Press("attack");
            }
            Assert(r.status=="done"&&r.results.All(x=>x.reward==0)&&(mode=="boxing"?self.score>0:self.correct>0),mode+" level "+level+" unchanged offline path");
        }
        // Offline rules mirror the existing authoritative server. Isolate the player before any bot move.
        var boxing=new PracticeSession("boxing",0,true,321);var fight=boxing.view.room;
        while(fight.status!="active")boxing.Advance(.05f);
        Assert(fight.roundEnds-fight.startAt==45000&&fight.endsAt-fight.startAt==170000,"Boxing 45-second rounds and authoritative match timeout");
        var boxer=fight.players[0];var opponent=fight.players[1];
        boxing.Press("focus");
        Assert(boxer.focus==0&&boxer.stamina==100,"Focus is locked until earned");
        boxing.Press("attack");
        Assert(boxer.score==2&&boxer.correct==1&&boxer.focus==9&&opponent.health==93&&boxer.stamina==93,"Normal punch: damage 7, points 2, focus 9, stamina 7");
        boxing.Press("attack");
        Assert(boxer.score==2&&opponent.health==93,"Boxing cooldown rejects second immediate punch");
        for(int i=0;i<10;i++)boxing.Advance(.05f);
        boxing.Press("counter");
        Assert(opponent.health==93&&boxer.score==2,"Counter needs a live defensive window");
        var sprint=new PracticeSession("sprint",0,true,322);var running=sprint.view.room;
        while(running.status!="active")sprint.Advance(.05f);
        Assert(running.distance==200&&running.endsAt-running.startAt==70000&&running.pattern.Length==8,"Sprint distance, timeout and pattern match online");
        var runner=running.players[0];string first=running.pattern[0];
        sprint.Press(first=="L"?"R":"L");
        Assert(runner.wrong==1&&runner.stepIndex==0&&runner.correct==0&&runner.stamina==98,"Wrong stride costs stamina and does not advance pattern");
        sprint.Press(first);
        Assert(runner.correct==0,"Immediate sprint input is rejected");
        for(int i=0;i<4;i++)sprint.Advance(.05f);
        sprint.Press(first);
        Assert(runner.correct==1&&runner.stepIndex==1&&runner.focus==5,"Correct stride advances once and earns focus");
        var idle=new PracticeSession("sprint",0,true,323);
        for(int i=0;i<1500&&idle.view.room.status!="done";i++)idle.Advance(.05f);
        Assert(idle.view.room.status=="done"&&!idle.view.room.results.Single(x=>x.id=="local0").eligible&&idle.view.room.results.All(x=>x.reward==0),"Idle sprint has no eligibility or economic reward");
        var feedback=new SportFeedback();
        var fSelf=new Athlete{id="p",health=100};var fOther=new Athlete{id="q",health=100};
        var fRoom=new Room{id="fight",mode="boxing",status="active",players=new[]{fSelf,fOther},phase="fight",round=1};
        Assert(feedback.Observe(fRoom,fSelf,10)==SportCue.None,"First snapshot must not replay old effects");
        fOther.health=93;Assert(feedback.Observe(fRoom,fSelf,11)==SportCue.Landed,"Confirmed landed punch produces impact effect");
        Assert(feedback.Observe(fRoom,fSelf,11)==SportCue.None,"Duplicate snapshot silent");
        fSelf.health=93;Assert(feedback.Observe(fRoom,fSelf,12)==SportCue.Impact,"Confirmed damage produces received-hit effect");
        fSelf.health=100;Assert(feedback.Observe(fRoom,fSelf,11)==SportCue.None,"Stale snapshot ignored");
        fSelf.health=93;Assert(feedback.Observe(fRoom,fSelf,13)==SportCue.None,"Stale snapshot did not replace baseline");
        fSelf.counter=true;fSelf.score=1;Assert(feedback.Observe(fRoom,fSelf,14)==SportCue.Block,"Scored defense unlock cue");
        fRoom.phase="rest";Assert(feedback.Observe(fRoom,fSelf,15)==SportCue.Round,"Round transition");
        fRoom.id="sprint";fRoom.mode="sprint";fSelf.wrong=2;
        Assert(feedback.Observe(fRoom,fSelf,1)==SportCue.None,"New room establishes baseline, not previous-room feedback");
        fSelf.correct++;Assert(feedback.Observe(fRoom,fSelf,2)==SportCue.Step,"Correct sprint step");
        fSelf.wrong++;Assert(feedback.Observe(fRoom,fSelf,3)==SportCue.Miss,"Wrong sprint step");
        fSelf.boost=true;Assert(feedback.Observe(fRoom,fSelf,4)==SportCue.Boost,"Earned boost transition");
        feedback.Reset();Assert(feedback.Observe(fRoom,fSelf,5)==SportCue.None,"Resume does not replay historical feedback");
        foreach(SportCue cue in Enum.GetValues(typeof(SportCue))){
            if(cue==SportCue.None)continue;var samples=SportFeedback.Samples(cue);
            Assert(samples.Length>0&&samples.Length<=7680&&samples.All(x=>float.IsFinite(x)&&Math.Abs(x)<=.7f)&&samples[0]==0&&samples.Last()==0&&samples.Any(x=>Math.Abs(x)>.02f),"Bounded original noise clip "+cue);
        }
        var fence=new ArenaRequestFence();int oldSession=fence.Session,oldSnapshot=fence.Snapshot;
        Assert(fence.IsSnapshot(oldSession,oldSnapshot),"Initial poll owns its snapshot lease");
        fence.Mutation();Assert(!fence.IsSnapshot(oldSession,oldSnapshot)&&fence.IsSession(oldSession),"Mutation invalidates older poll without ending session");
        int liveSnapshot=fence.Snapshot;Assert(fence.IsSnapshot(oldSession,liveSnapshot),"New poll owns current lease");
        fence.NewSession();Assert(!fence.IsSession(oldSession)&&!fence.IsSnapshot(oldSession,liveSnapshot),"Practice/logout invalidates prior callbacks");
        Assert(ArenaAccessPolicy.Fresh(true,false,5)&&!ArenaAccessPolicy.Fresh(true,false,5.01f),"Controls require recent authoritative snapshot");
        Assert(!ArenaAccessPolicy.Fresh(false,false,0)&&!ArenaAccessPolicy.Fresh(true,true,0)&&!ArenaAccessPolicy.Fresh(true,false,-1),"No controls for signed-out, connection error or invalid clock");
        Assert(ArenaAccessPolicy.Message("register",403,"Invitation invalid, expired, or already used.",false).Contains("mwaliko"),"Invitation error localized, not misreported as admin");
        Assert(ArenaAccessPolicy.Message("register",403,"Use the secure admin setup page.",true).Contains("admin"),"Reserved admin account guidance");
        Assert(ArenaAccessPolicy.Message("join",503,"New online racing is not enabled.",false).Contains("mazoezi"),"Disabled online racing points to free practice");
        Assert(!ArenaAccessPolicy.Message("state",500,"internal-secret-marker",true).Contains("internal-secret-marker"),"Unknown server response never shown verbatim");
        Assert(ArenaAccessPolicy.Message("account/verify",400,"Invalid or expired verification code.",true).Contains("expired"),"Expired verification guidance");
        Assert(ArenaAccessPolicy.Message("state",401,null,false).Contains("Ingia tena"),"Session expiry offers sign in");
        Assert(!new HealthFeatures().privateRooms,"Private rooms fail closed in older health/state responses");
        Assert(!new HealthFeatures().monthlyRanks,"Monthly rankings fail closed in older health/state responses");
        Assert(new MonthlyRank{lp=long.MaxValue,rank=1}.lp==long.MaxValue,"Monthly rank LP uses 64-bit storage");
        Assert(ArenaAccessPolicy.Message("private-room/join",404,"Private invitation unavailable.",true).Contains("expired"),"Expired or unknown private invite has safe shared message");
        Assert(ArenaAccessPolicy.Message("private-room/create",503,"Private rooms are not enabled.",false).Contains("havijafunguliwa"),"Disabled private mode localized");
        Console.WriteLine(checks+" checks passed.");
    }
}
