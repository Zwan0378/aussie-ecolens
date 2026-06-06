import os
os.environ['MPLCONFIGDIR'] = '/tmp'

import json
import urllib.parse
import urllib.request
import base64
import hashlib
import boto3
import cv2
import torch
import torchvision.transforms as transforms
from pathlib import Path
from PIL import Image
import numpy as np
from megadetector.detection import run_detector_batch

MODELS_BUCKET = os.environ.get('MODELS_BUCKET', 'ecolens-models-zifan-2026')
THUMBNAILS_BUCKET = os.environ.get('THUMBNAILS_BUCKET', 'ecolens-thumbnails-zifan-2026')
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', 'arn:aws:sns:us-east-1:162923527008:ecolens-notifications')
GCP_INGEST_URL = os.environ.get('GCP_INGEST_URL')
INTERNAL_API_KEY = os.environ.get('INTERNAL_API_KEY')
DETECTOR_KEY = os.environ.get('DETECTOR_KEY', 'mdv5a.pt')
CLASSIFIER_KEY = os.environ.get('CLASSIFIER_KEY', 'model.pt')
CONF_THRESH = float(os.environ.get('LOWER_CONF', '0.05'))
SNIP_SIZE = int(os.environ.get('SNIP_SIZE', '600'))
THUMB_SIZE = int(os.environ.get('THUMB_SIZE', '512'))
VIDEO_EXTS = {'.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v'}

CLASSES = ['Alectura_lathami', 'Antechinus_agilis', 'Bos_taurus', 'Burhinus_grallarius', 'Canis_familiaris', 'Chalcophaps_longirostris', 'Colluricincla_harmonica', 'Corcorax_melanorhamphos', 'Dacelo_novaeguineae', 'Dama_dama', 'Eopsaltria_australis', 'Felis_catus', 'Geopelia_humeralis', 'Gymnorhina_tibicen', 'Homo_sapiens', 'Isoodon_macrourus', 'Lepus_europaeus', 'Macropus_giganteus', 'Menura_novaehollandiae', 'Mus_musculus', 'Oryctolagus_cuniculus', 'Perameles_nasuta', 'Pitta_versicolor', 'Rattus', 'Rattus_fuscipes', 'Rattus_rattus', 'Strepera_graculina', 'Sus_scrofa', 'Tachyglossus_aculeatus', 'Thylogale_stigmatica', 'Trichosurus_caninus', 'Trichosurus_cunninghami', 'Trichosurus_vulpecula', 'Varanus_varius', 'Vombatus_ursinus', 'Vulpes_vulpes', 'Wallabia_bicolor', 'Canis_dingo', 'Capra_hircus', 'Casuarius_casuarius', 'Heteromyias_cinereifrons', 'Hypsiprymnodon_moschatus', 'Megapodius_reinwardt', 'Notamacropus_rufogriseus', 'Orthonyx_spaldingii', 'Uromys_caudimaculatus']

# Scientific -> common name, applied once at the AWS boundary so Firestore, SNS,
# and queries all speak human-friendly names (rubric 2.2.1 examples are common
# names). Canonical source: backend/shared/species_names.json (kept 1:1 with
# CLASSES above). Canis_familiaris -> "domestic dog" and Canis_dingo -> "dingo"
# deliberately resolve a debated taxonomy (labels.txt labelled both "dingo").
SCI_TO_COMMON = {
    'Alectura_lathami': 'brushturkey',
    'Antechinus_agilis': 'antechinus',
    'Bos_taurus': 'cattle',
    'Burhinus_grallarius': 'bush thick-knee',
    'Canis_familiaris': 'domestic dog',
    'Chalcophaps_longirostris': 'emerald dove',
    'Colluricincla_harmonica': 'grey shrikethrush',
    'Corcorax_melanorhamphos': 'white-winged chough',
    'Dacelo_novaeguineae': 'kookaburra',
    'Dama_dama': 'fallow deer',
    'Eopsaltria_australis': 'eastern yellow robin',
    'Felis_catus': 'cat',
    'Geopelia_humeralis': 'bar-shouldered dove',
    'Gymnorhina_tibicen': 'magpie',
    'Homo_sapiens': 'human',
    'Isoodon_macrourus': 'northern brown bandicoot',
    'Lepus_europaeus': 'hare',
    'Macropus_giganteus': 'kangaroo',
    'Menura_novaehollandiae': 'lyrebird',
    'Mus_musculus': 'house mouse',
    'Oryctolagus_cuniculus': 'rabbit',
    'Perameles_nasuta': 'long-nosed bandicoot',
    'Pitta_versicolor': 'noisy pitta',
    'Rattus': 'unidentified rat',
    'Rattus_fuscipes': 'bush rat',
    'Rattus_rattus': 'black rat',
    'Strepera_graculina': 'pied currawong',
    'Sus_scrofa': 'wild boar',
    'Tachyglossus_aculeatus': 'echidna',
    'Thylogale_stigmatica': 'pademelon',
    'Trichosurus_caninus': 'short-eared possum',
    'Trichosurus_cunninghami': 'mountain brushtail',
    'Trichosurus_vulpecula': 'common brushtail',
    'Varanus_varius': 'lace monitor',
    'Vombatus_ursinus': 'wombat',
    'Vulpes_vulpes': 'fox',
    'Wallabia_bicolor': 'swamp wallaby',
    'Canis_dingo': 'dingo',
    'Capra_hircus': 'goat',
    'Casuarius_casuarius': 'cassowary',
    'Heteromyias_cinereifrons': 'grey-headed robin',
    'Hypsiprymnodon_moschatus': 'musky rat-kangaroo',
    'Megapodius_reinwardt': 'orange-footed scrubfowl',
    'Notamacropus_rufogriseus': 'red-necked wallaby',
    'Orthonyx_spaldingii': 'northern chowchilla',
    'Uromys_caudimaculatus': 'giant white-tailed rat',
}


def to_common(sci):
    return SCI_TO_COMMON.get(sci, sci)  # map is complete; fallback rarely hit


s3 = boto3.client('s3')
sns = boto3.client('sns')

DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'

_detector_path = None
_classifier = None

transform = transforms.Compose([
    transforms.Resize((480, 480)),
    transforms.ToTensor(),
])


def _download_model(key):
    local_path = f'/tmp/{key}'
    if not os.path.exists(local_path):
        print(f'Downloading model {key} from s3://{MODELS_BUCKET}...')
        s3.download_file(MODELS_BUCKET, key, local_path)
        print(f'Downloaded {key}')
    return local_path


def _get_detector_path():
    global _detector_path
    if _detector_path is None:
        _detector_path = _download_model(DETECTOR_KEY)
    return _detector_path


def _get_classifier():
    global _classifier
    if _classifier is None:
        path = _download_model(CLASSIFIER_KEY)
        model = torch.load(path, map_location=DEVICE, weights_only=False)
        model.eval()
        model.to(DEVICE)
        _classifier = model
        print('Classifier loaded')
    return _classifier


def compute_md5(file_path):
    h = hashlib.md5()
    with open(file_path, 'rb') as f:
        for chunk in iter(lambda: f.read(8192), b''):
            h.update(chunk)
    return h.hexdigest()


def is_duplicate(md5):
    marker_key = f'dedup/{md5}'
    try:
        s3.head_object(Bucket=THUMBNAILS_BUCKET, Key=marker_key)
        return True
    except Exception:
        return False


def mark_processed(md5, original_key):
    marker_key = f'dedup/{md5}'
    s3.put_object(Bucket=THUMBNAILS_BUCKET, Key=marker_key, Body=original_key.encode('utf-8'))


def generate_thumbnail(image_path, original_key):
    img = Image.open(image_path).convert('RGB')
    img.thumbnail((THUMB_SIZE, THUMB_SIZE), Image.BILINEAR)

    base = os.path.basename(original_key)
    stem = os.path.splitext(base)[0]
    thumb_key = f'thumbnails/{stem}.jpg'
    thumb_path = f'/tmp/thumb_{stem}.jpg'

    img.save(thumb_path, 'JPEG', quality=85)
    s3.upload_file(thumb_path, THUMBNAILS_BUCKET, thumb_key)
    print(f'Thumbnail uploaded to s3://{THUMBNAILS_BUCKET}/{thumb_key}')

    if os.path.exists(thumb_path):
        os.remove(thumb_path)

    return thumb_key


def classify_crop(crop):
    t = transform(crop).unsqueeze(0).permute(0, 2, 3, 1).to(DEVICE)
    with torch.no_grad():
        logits = _get_classifier()(t)
        probs = torch.softmax(logits, dim=1)[0].cpu().numpy()
    best_idx = int(np.argmax(probs))
    return CLASSES[best_idx], float(probs[best_idx])


def detect_and_classify(image_path):
    detector_path = _get_detector_path()
    _get_classifier()

    results = run_detector_batch.load_and_run_detector_batch(
        image_file_names=[image_path],
        model_file=detector_path,
    )

    species_found = []

    for entry in results:
        detections = entry.get('detections', [])
        img = Image.open(image_path).convert('RGB')
        W, H = img.size

        for detection in detections:
            if detection.get('category') != '1':
                continue
            if detection.get('conf', 0) < CONF_THRESH:
                continue

            x, y, w, h = detection['bbox']
            crop = img.crop((int(x * W), int(y * H), int((x + w) * W), int((y + h) * H)))
            crop = crop.resize((SNIP_SIZE, SNIP_SIZE), Image.BILINEAR)

            species, confidence = classify_crop(crop)
            species_found.append({
                'species': species,
                'confidence': confidence,
                'detection_conf': float(detection['conf']),
            })

    return species_found


def extract_video_frames(video_path):
    frames = []
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    frame_interval = int(fps)
    idx = 0
    saved = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if idx % frame_interval == 0:
            frame_path = f'/tmp/frame_{saved}.jpg'
            cv2.imwrite(frame_path, frame)
            frames.append(frame_path)
            saved += 1
        idx += 1

    cap.release()
    print(f'Extracted {len(frames)} frames from video')
    return frames


def process_video(video_path):
    # Per the tutor's official ruling: for a video, the tag count for species X
    # is the MAXIMUM per-frame box count of X across all extracted (1 fps)
    # frames — not the sum across frames, not the unique-individual count.
    # Example: frame1 has Sus_scrofa=4, frame2 has Sus_scrofa=1 -> Sus_scrofa=4.
    # We emit max_counts[sp] copies of sp's best-confidence detection so the
    # downstream tags_from_species_list (GCP utils.py) — which counts list
    # occurrences — yields exactly {sp: max_counts[sp]}. publish_notifications
    # already de-dupes by species, so repeated entries still send one email per
    # species.
    frames = extract_video_frames(video_path)
    max_counts = {}
    best_per_species = {}

    for frame_path in frames:
        results = detect_and_classify(frame_path)
        frame_counts = {}
        for r in results:
            sp = r['species']
            frame_counts[sp] = frame_counts.get(sp, 0) + 1
            if sp not in best_per_species or r['confidence'] > best_per_species[sp]['confidence']:
                best_per_species[sp] = r
        for sp, cnt in frame_counts.items():
            if cnt > max_counts.get(sp, 0):
                max_counts[sp] = cnt
        if os.path.exists(frame_path):
            os.remove(frame_path)

    out = []
    for sp, cnt in max_counts.items():
        # Independent dict copies (not aliased references) — to_common's in-place
        # mutation at lambda_handler is idempotent today, but copies stop a
        # future per-entry mutation from silently corrupting all aliased entries.
        out.extend([dict(best_per_species[sp]) for _ in range(cnt)])
    return out


def publish_notifications(species_list, key):
    seen = set()
    for r in species_list:
        sp = r['species']
        if sp in seen:
            continue
        seen.add(sp)
        try:
            sns.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=f'New observation: {sp}',
                Message=f'A new file tagged with species "{sp}" was added to EcoLens.\n\nFile: {key}\nConfidence: {r["confidence"]:.2f}',
                MessageAttributes={
                    'species': {'DataType': 'String', 'StringValue': sp}
                },
            )
            print(f'Published notification for species: {sp}')
        except Exception as e:
            print(f'Failed to publish notification for {sp}: {e}')


def post_to_gcp(payload):
    """Send detection results to the GCP ingest endpoint (cross-cloud write to Firestore)."""
    if not GCP_INGEST_URL:
        print('GCP_INGEST_URL not set; skipping Firestore write')
        return
    try:
        data = json.dumps(payload).encode('utf-8')
        req = urllib.request.Request(GCP_INGEST_URL, data=data, method='POST')
        req.add_header('Content-Type', 'application/json')
        if INTERNAL_API_KEY:
            req.add_header('X-Internal-Key', INTERNAL_API_KEY)
        with urllib.request.urlopen(req, timeout=30) as resp:
            print(f'GCP ingest response: {resp.status}')
    except Exception as e:
        print(f'Failed to post to GCP ingest: {e}')


def _parse_s3_url(url):
    """https://{bucket}.s3[.region].amazonaws.com/{key} -> (bucket, key)."""
    if not url or '://' not in url:
        return None, None
    host, _, key = url.split('://', 1)[1].partition('/')
    if '.s3' not in host:
        return None, None
    bucket = host.split('.s3', 1)[0]
    key = urllib.parse.unquote(key)
    return (bucket or None), (key or None)


def handle_delete_http(data):
    """Delete S3 objects (full images + thumbnails) for the given URLs. Called by
    GCP's delete endpoint so a delete removes storage objects, not just DB rows
    (rubric 2.3.2). Idempotent + best-effort: missing objects are not an error.

    Also clears the dedup marker dedup/{md5} for each deleted file: without this,
    re-uploading an identical file after deleting it would be silently treated as
    a duplicate and skipped (a confusing demo footgun). 'Delete' should mean the
    file is truly gone, including from the dedup ledger."""
    deleted = []
    for url in (data.get('urls') or []):
        bucket, key = _parse_s3_url(url)
        if not bucket or not key:
            continue
        try:
            s3.delete_object(Bucket=bucket, Key=key)
            deleted.append(key)
        except Exception as e:
            print(f'Failed to delete s3://{bucket}/{key}: {e}')
    for md5 in (data.get('md5s') or []):
        marker_key = f'dedup/{md5}'
        try:
            s3.delete_object(Bucket=THUMBNAILS_BUCKET, Key=marker_key)
            deleted.append(marker_key)
        except Exception as e:
            print(f'Failed to delete dedup marker {marker_key}: {e}')
    return {
        'statusCode': 200,
        'headers': {'Content-Type': 'application/json'},
        'body': json.dumps({'deleted': deleted, 'count': len(deleted)}),
    }


def handle_notify_http(data):
    """Publish SNS email notifications for species that were MANUALLY added to
    files via the tag-edit API. The S3-upload path already notifies on auto ML
    tagging (the species "added" case); this covers the species "updated" case
    from spec 4.4 ("added or updated to the system"). Per-species SNS
    FilterPolicy still decides who actually receives an email, so we can publish
    every added species unconditionally."""
    species = data.get('species') or []
    ref = data.get('ref') or 'an existing file'
    seen = set()
    published = []
    for sp in species:
        if not sp or sp in seen:
            continue
        seen.add(sp)
        try:
            sns.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=f'Tag added: {sp}',
                Message=f'The species "{sp}" was added to {ref} in EcoLens.',
                MessageAttributes={
                    'species': {'DataType': 'String', 'StringValue': sp}
                },
            )
            published.append(sp)
        except Exception as e:
            print(f'Failed to publish manual-add notification for {sp}: {e}')
    return {
        'statusCode': 200,
        'headers': {'Content-Type': 'application/json'},
        'body': json.dumps({'notified': published, 'count': len(published)}),
    }


def handle_inference_http(event):
    """Function URL handler: run ML on an uploaded image and return species (stores
    nothing, for query-by-image), OR delete S3 objects when action == 'delete'."""
    headers = {k.lower(): v for k, v in (event.get('headers') or {}).items()}
    if INTERNAL_API_KEY and headers.get('x-internal-key') != INTERNAL_API_KEY:
        return {'statusCode': 401, 'body': json.dumps({'error': 'unauthorized'})}

    raw = event.get('body') or ''
    if event.get('isBase64Encoded'):
        raw = base64.b64decode(raw).decode('utf-8')
    try:
        data = json.loads(raw) if raw else {}
    except Exception:
        data = {}

    if data.get('action') == 'delete':
        return handle_delete_http(data)

    if data.get('action') == 'notify':
        return handle_notify_http(data)

    image_b64 = data.get('image_b64')
    if not image_b64:
        return {'statusCode': 400, 'body': json.dumps({'error': 'missing image_b64'})}

    tmp = '/tmp/query_image.jpg'
    with open(tmp, 'wb') as f:
        f.write(base64.b64decode(image_b64))
    try:
        species = detect_and_classify(tmp)
    finally:
        # Query-by-image must not persist the query file (rubric 2.2.3).
        if os.path.exists(tmp):
            os.remove(tmp)

    # Return common names so GCP queries the common-name tags it now stores.
    for r in species:
        r['species'] = to_common(r['species'])

    return {
        'statusCode': 200,
        'headers': {'Content-Type': 'application/json'},
        'body': json.dumps({'species': species}),
    }


def lambda_handler(event, context):
    # A Function URL (HTTP) invocation has no 'Records'; treat it as a
    # query-by-image inference request (run ML, return species, store nothing).
    if 'Records' not in event:
        return handle_inference_http(event)

    try:
        record = event['Records'][0]
        bucket = record['s3']['bucket']['name']
        key = urllib.parse.unquote_plus(record['s3']['object']['key'])

        if key.endswith('/') or os.path.basename(key) == '':
            print(f'Skipping folder placeholder: {key}')
            return {'statusCode': 200, 'body': json.dumps({'skipped': key})}

        print(f'Processing s3://{bucket}/{key}')

        local_file = f'/tmp/{os.path.basename(key)}'
        s3.download_file(bucket, key, local_file)

        md5 = compute_md5(local_file)
        if is_duplicate(md5):
            print(f'Duplicate detected (md5={md5}), skipping: {key}')
            # Remove the just-uploaded duplicate object so a re-upload that beat
            # the pre-upload dedup gate (e.g. two concurrent uploads of the same
            # file) doesn't leave an orphan wasting storage. Best-effort.
            try:
                s3.delete_object(Bucket=bucket, Key=key)
            except Exception as e:
                print(f'Failed to delete duplicate object s3://{bucket}/{key}: {e}')
            if os.path.exists(local_file):
                os.remove(local_file)
            return {
                'statusCode': 200,
                'body': json.dumps({'key': key, 'duplicate': True, 'md5': md5})
            }

        ext = os.path.splitext(key)[1].lower()
        is_video = ext in VIDEO_EXTS

        if is_video:
            species = process_video(local_file)
            thumb_key = None
        else:
            thumb_key = generate_thumbnail(local_file, key)
            species = detect_and_classify(local_file)

        # Translate scientific -> common for BOTH branches before SNS and the
        # Firestore write, so notifications, tags, and queries all use common
        # names. (One place covers publish_notifications AND post_to_gcp.)
        for r in species:
            r['species'] = to_common(r['species'])

        print(f'Detected species: {species}')

        if species:
            publish_notifications(species, key)

        post_to_gcp({
            'bucket': bucket,
            'key': key,
            'md5': md5,
            'type': 'video' if is_video else 'image',
            'thumbnail_bucket': THUMBNAILS_BUCKET,
            'thumbnail': thumb_key,
            'species': species,
        })

        mark_processed(md5, key)

        if os.path.exists(local_file):
            os.remove(local_file)

        return {
            'statusCode': 200,
            'body': json.dumps({
                'key': key,
                'thumbnail': thumb_key,
                'md5': md5,
                'type': 'video' if is_video else 'image',
                'species': species,
            })
        }

    except Exception as e:
        print(f'Error: {str(e)}')
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }