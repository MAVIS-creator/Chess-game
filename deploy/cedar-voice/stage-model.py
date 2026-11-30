"""Run only on approved GCP staging, not a developer PC; no inference."""
import argparse,hashlib,json,os
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--approved-gcp-staging',action='store_true');p.add_argument('--output',type=Path,required=True);args=p.parse_args()
if not args.approved_gcp_staging or not os.getenv('GOOGLE_CLOUD_PROJECT'):p.error('Explicit approved GCP staging environment required')
from huggingface_hub import snapshot_download
revision='749d1c1a46eb10492095d68fbcf55691ccf137cd'
root=Path(snapshot_download(repo_id='ResembleAI/chatterbox-turbo',revision=revision,local_dir=args.output))
files={str(f.relative_to(root)):hashlib.sha256(f.read_bytes()).hexdigest() for f in root.rglob('*') if f.is_file() and '.cache' not in f.parts}
(root/'artifact.json').write_text(json.dumps({'model':'ResembleAI/chatterbox-turbo','revision':revision,'sha256':files},indent=2))
