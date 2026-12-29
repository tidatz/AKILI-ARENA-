#!/usr/bin/env python3
"""Reproducible, local-only evidence for a pinned source commit. Never deploys."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent

def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args], text=True).strip()

def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def run(args, cwd, env, out, name, timeout=180):
    result = subprocess.run([str(a) for a in args], cwd=cwd, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, timeout=timeout)
    (out / (name + ".log")).write_text(result.stdout)
    require(result.returncode == 0, name + " failed; inspect its local log")
    return result.stdout

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--commit", required=True, help="Exact 40-character Git commit already available locally")
    parser.add_argument("--node", type=Path, default=shutil.which("node"), help="Existing Node.js executable")
    parser.add_argument("--dotnet-root", required=True, type=Path, help="Existing verified .NET 8 SDK directory")
    parser.add_argument("--evidence-dir", required=True, type=Path, help="New directory for evidence and logs")
    parser.add_argument("--apk", type=Path, help="Optional existing APK artifact; never downloads")
    parser.add_argument("--artifact-source", help="Source commit read from build provider, not inferred")
    args = parser.parse_args()
    require(re.fullmatch(r"[a-f0-9]{40}", args.commit), "Use an exact commit SHA.")
    commit = git("rev-parse", args.commit + "^{commit}")
    require(commit == args.commit, "Commit mismatch")
    if args.apk:
        require(args.artifact_source == commit, "APK source attestation must match this exact commit")
    else:
        require(not args.artifact_source, "Specify APK with its source attestation")
    output = args.evidence_dir.resolve()
    output.mkdir(parents=True, exist_ok=False)
    manifest = {"source_commit": commit, "source_tree": git("rev-parse", commit + "^{tree}"),
                "scope": "local synthetic evidence only; not release approval",
                "unity_compile": "not run", "physical_device": "not run", "production": "not run",
                "real_payment": "not run", "checks": {}}
    try:
        with tempfile.TemporaryDirectory(prefix="arena-gate-") as tmp:
            base = Path(tmp)
            source = base / "source"; source.mkdir()
            archive = base / "source.tar"
            subprocess.run(["git", "-C", str(ROOT), "archive", "--format=tar", "-o", str(archive), commit], check=True)
            with tarfile.open(archive) as tar:
                tar.extractall(source, filter="data")
            # Do not inherit production credentials, provider endpoints, proxy or runtime config.
            home = base / "home"; home.mkdir()
            env = {"HOME": str(home), "PATH": os.defpath + ":/usr/local/bin",
                   "LANG": "C.UTF-8", "DOTNET_CLI_HOME": str(home), "DOTNET_NOLOGO": "1",
                   "DOTNET_CLI_TELEMETRY_OPTOUT": "1", "DOTNET_SKIP_FIRST_TIME_EXPERIENCE": "1"}
            node = args.node.resolve() if args.node else None
            require(node is not None and node.is_file(), "Node.js 24+ required.")
            env["PATH"] = str(node.parent) + ":" + env["PATH"]
            node_version = run([node, "--version"], source, env, output, "node-version").strip()
            require(int(node_version.split(".")[0].lstrip("v")) >= 24, "Node.js 24+ required.")
            manifest["node"] = node_version
            files = sorted((source / "backend/test").glob("*.test.mjs"))
            require(files, "Backend tests absent")
            log = run([node, "--test", "--test-reporter=spec", *files], source / "backend", env, output, "backend")
            tests = re.search(r"^ℹ tests (\d+)\s*$", log, re.M)
            passed = re.search(r"^ℹ pass (\d+)\s*$", log, re.M)
            fail = re.search(r"^ℹ fail (\d+)\s*$", log, re.M)
            require(tests and passed and fail and int(tests[1])>0 and tests[1]==passed[1] and int(fail[1])==0,
                    "Cannot establish all backend tests passed")
            manifest["checks"]["backend"] = {"passed": int(passed[1]), "total": int(tests[1])}
            sdk = args.dotnet_root.resolve()
            dotnet = sdk / "dotnet"
            require(dotnet.is_file(), "Existing .NET SDK missing")
            sdk_version = run([dotnet, "--version"], source, env, output, "dotnet-version").strip()
            require(sdk_version.startswith("8."), "A .NET 8 SDK is required")
            manifest["dotnet_sdk"] = sdk_version
            csc = sdk / "sdk" / sdk_version / "Roslyn/bincore/csc.dll"
            refs = sorted((sdk / "packs/Microsoft.NETCore.App.Ref").glob("8.*/ref/net8.0"))
            require(csc.is_file() and len(refs)>0, "Compiler or .NET 8 reference assemblies absent")
            assemblies = sorted(refs[-1].glob("*.dll"))
            require(assemblies, "Reference assemblies missing")
            ref_file = base / "refs.rsp"
            ref_file.write_text("".join('-r:"' + str(x) + '"\n' for x in assemblies))
            dll = base / "RacingChecks.dll"
            dll.with_suffix(".runtimeconfig.json").write_text(json.dumps({"runtimeOptions":{"tfm":"net8.0","framework":{"name":"Microsoft.NETCore.App","version":"8.0.0"}}}))
            models = ["ArenaPractice", "ArcadeRaceDrive", "ArenaProtocol", "ArenaSportFeedback", "ArenaAccessPolicy"]
            run([dotnet, csc, "-nologo", "-noconfig", "-nostdlib", "-warnaserror+", "-target:exe", "-out:"+str(dll),
                 "@"+str(ref_file), source/"qa/racing/Program.cs", source/"qa/racing/UnityResourceStub.cs",
                 *[source/"Unity/Assets/Scripts"/(m+".cs") for m in models]], source, env, output, "portable-compile")
            log = run([dotnet, dll], source, env, output, "portable-model")
            passed = re.search(r"^(\d+) checks passed\.$", log, re.M)
            require(passed and int(passed[1])>0, "No model test pass count")
            manifest["checks"]["portable_CSharp"] = {"passed": int(passed[1]), "total": int(passed[1])}
            from tree_sitter import Language, Parser
            import tree_sitter_c_sharp as grammar
            p = Parser(Language(grammar.language()))
            files = sorted((source/"Unity/Assets").rglob("*.cs")) + sorted((source/"qa").rglob("*.cs"))
            require(len(files)>0 and all(not p.parse(f.read_bytes()).root_node.has_error for f in files), "C# syntax parse failed")
            manifest["checks"]["CSharp_syntax_only"] = len(files)
            log = run([node, source/"backend/qa/arcade-four-clients.mjs"], source/"backend", env, output, "four-client", 150)
            race = json.loads(next(line for line in log.splitlines() if line.startswith('{"elapsedSeconds"')))
            require(race["fourClients"] and len(race["results"])==4 and race["entries"]==4 and race["ledgerBalanced"]
                    and all(x["progress"]==840 and x["correct"]==9 and x["eligible"] for x in race["results"])
                    and [x["reward"] for x in race["results"]]==[30,15,5,0], "Four-client full race criteria not met")
            manifest["checks"]["synthetic_four_client_race"] = race
        if args.apk:
            with zipfile.ZipFile(args.apk) as apk:
                names=apk.namelist()
                require(apk.testzip() is None and "AndroidManifest.xml" in names and any(re.fullmatch(r"classes(?:\d+)?\.dex", n) for n in names), "APK archive failed integrity or shape")
            manifest["artifact"] = {"sha256": sha256(args.apk), "bytes": args.apk.stat().st_size,
                                    "source_claim": args.artifact_source, "zip_integrity": True,
                                    "source_provenance": "operator-supplied provider attestation; not inferred from ZIP",
                                    "signature_verified": False, "install_verified": False}
        else:
            manifest["artifact"] = "not supplied"
        manifest["status"] = "local checks passed"
    except Exception as e:
        manifest["status"] = "blocked or failed"
        manifest["error"] = str(e)
        raise
    finally:
        (output/"manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps(manifest, indent=2))

if __name__ == "__main__":
    main()
