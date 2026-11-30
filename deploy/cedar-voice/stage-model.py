"""Stage the pinned Chatterbox runtime files on approved GCP infrastructure."""
import argparse
import hashlib
import json
import os
from pathlib import Path

MODEL = "ResembleAI/chatterbox-turbo"
REVISION = "749d1c1a46eb10492095d68fbcf55691ccf137cd"
# The pinned Turbo loader uses the mean-flow decoder. The alternate decoder
# would add another GB without being read by from_local().
WEIGHTS = {
    "conds.pt": "b1852099306fd6a7814eb9d0bd10186caba7249596cc23868f78a0eefbfa5033",
    "s3gen_meanflow.safetensors": "d65cb687a2ed581ee6cc297e919ffefa63386944f42364ae13b78a594945514f",
    "t3_turbo_v1.safetensors": "fcf1f8c1d651bb7e3acd69ee5be269b4ac10c02980b7708213d598bc9f7cdf87",
    "ve.safetensors": "f0921cab452fa278bc25cd23ffd59d36f816d7dc5181dd1bef9751a7fb61f63c",
}
TOKENIZER = (
    "added_tokens.json", "merges.txt", "special_tokens_map.json",
    "tokenizer_config.json", "vocab.json",
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--approved-gcp-staging", action="store_true")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not args.approved_gcp_staging or not os.getenv("GOOGLE_CLOUD_PROJECT"):
        parser.error("Explicit approved GCP staging environment required")

    from huggingface_hub import snapshot_download

    names = sorted([*WEIGHTS, *TOKENIZER])
    root = Path(snapshot_download(repo_id=MODEL, revision=REVISION,
                                  allow_patterns=names, local_dir=args.output))
    sizes, hashes = {}, {}
    for name in names:
        path = root / name
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if name in WEIGHTS and digest != WEIGHTS[name]:
            raise ValueError(f"Publisher digest mismatch for {name}")
        hashes[name] = digest
        sizes[name] = path.stat().st_size
    manifest = dict(model=MODEL, revision=REVISION, license="MIT",
                    sha256=hashes, bytes=sizes, total_bytes=sum(sizes.values()))
    temporary = root / "artifact.json.tmp"
    temporary.write_text(json.dumps(manifest, indent=2) + "\n")
    temporary.replace(root / "artifact.json")


if __name__ == "__main__":
    main()
