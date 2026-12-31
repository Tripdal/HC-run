"""Makes the movement clips for the game with NVIDIA Kimodo. Run it where Kimodo is installed:

    python kimodo_clips.py            all clips, two versions each
    python kimodo_clips.py run fall   only clips whose name contains one of these words

Clips land in the folder "clips". Finished clips are skipped, so it can be stopped and started again.
"""
import json, os, sys, time
os.environ.setdefault("TEXT_ENCODER_DEVICE", "cpu")  # small graphics cards: the text model runs on the processor

VERSIONS = 2
CLIPS = {  # name: (seconds, description)
    "scammer_run": (4, "A person sprints forward at full speed, pumping both arms."),
    "scammer_sneak": (5, "A person sneaks forward in a crouched, stealthy way."),
    "scammer_flee": (4, "A scared person runs away in panic, looking back over the shoulder."),
    "scammer_fall": (4, "A person is hit from the front, stumbles and falls backwards onto the ground."),
    "podium_jump": (5, "A happy person jumps for joy several times on the spot with both arms raised."),
    "podium_dance": (8, "A happy person dances cheerfully on the spot."),
    "podium_fist": (5, "A person stands and pumps one fist in the air to celebrate a victory."),
    "podium_wave": (5, "A happy person stands and waves at the crowd with one hand raised."),
    "podium_clap": (5, "A person stands and claps both hands in front of the chest."),
    "podium_sad": (6, "A sad person stands with slumped shoulders and shakes their head."),
    "crowd_cheer": (6, "An excited person stands and cheers, raising both arms again and again."),
    "crowd_idle": (8, "A person stands relaxed, shifts their weight from one leg to the other and looks around."),
}


def main():
    words = sys.argv[1:]; todo = [(n, v) for n in CLIPS if not words or any(w in n for w in words) for v in range(VERSIONS)]
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "clips"); os.makedirs(out, exist_ok=True)
    path = lambda n, v: os.path.join(out, f"{n}_{v}.npz")
    todo = [t for t in todo if not os.path.exists(path(*t))]
    if not todo: print("Nothing to do: all clips are in", out); return
    import torch
    from kimodo import DEFAULT_MODEL, load_model
    from kimodo.exports.motion_io import save_kimodo_npz
    from kimodo.tools import seed_everything
    device = "cuda:0" if torch.cuda.is_available() else "cpu"; print("Runs on", device, "- loading the model once for all clips")
    model, name = load_model(os.environ.get("KIMODO_MODEL", DEFAULT_MODEL), device=device, default_family="Kimodo", return_resolved_name=True)
    with open(os.path.join(out, "clips.json"), "w", encoding="utf8") as f: json.dump({"model": name, "fps": float(model.fps), "clips": CLIPS}, f, indent=1)
    for i, (n, v) in enumerate(todo, 1):
        sec, text = CLIPS[n]; start = time.time(); seed_everything(100 + v)
        r = model([text], [int(sec * model.fps)], constraint_lst=[], num_denoising_steps=100, num_samples=1, multi_prompt=True, num_transition_frames=5, post_processing=True, return_numpy=True)
        one = {k: (x[0] if hasattr(x, "shape") and len(x.shape) and x.shape[0] == 1 else x) for k, x in r.items()}
        tmp = path(n, v)[:-4] + "_part.npz"; save_kimodo_npz(tmp, one); os.replace(tmp, path(n, v)); print(f"{i}/{len(todo)} {n}_{v}  {time.time() - start:.0f} s", flush=True)
    print("Done. Send the folder", out)


if __name__ == "__main__": main()
