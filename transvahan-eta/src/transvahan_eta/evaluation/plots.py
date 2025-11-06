import json
from pathlib import Path
import matplotlib.pyplot as plt

def plot_history(exp_dir: Path):
    hist_path = exp_dir / "history.json"
    if not hist_path.exists():
        print(f"No history.json at {hist_path}")
        return
    history = json.loads(hist_path.read_text())
    epochs = list(range(len(history["train_loss"])))

    plt.figure()
    plt.plot(epochs, history["train_loss"], label="train_loss")
    plt.plot(epochs, history["val_loss"], label="val_loss")
    plt.xlabel("epoch")
    plt.ylabel("loss")
    plt.legend()
    plt.tight_layout()
    plt.savefig(exp_dir / "loss_curves.png")
    plt.close()
