import os
import json
import urllib.parse
import boto3
import torch
import torchvision.transforms as transforms
from pathlib import Path
from PIL import Image
import numpy as np
from megadetector.detection import run_detector_batch

MODELS_BUCKET = os.environ.get('MODELS_BUCKET', 'ecolens-models-zifan-2026')
DETECTOR_KEY = os.environ.get('DETECTOR_KEY', 'mdv5a.pt')
CLASSIFIER_KEY = os.environ.get('CLASSIFIER_KEY', 'model.pt')
CONF_THRESH = float(os.environ.get('LOWER_CONF', '0.05'))
SNIP_SIZE = int(os.environ.get('SNIP_SIZE', '600'))

CLASSES = ['Alectura_lathami', 'Antechinus_agilis', 'Bos_taurus', 'Burhinus_grallarius', 'Canis_familiaris', 'Chalcophaps_longirostris', 'Colluricincla_harmonica', 'Corcorax_melanorhamphos', 'Dacelo_novaeguineae', 'Dama_dama', 'Eopsaltria_australis', 'Felis_catus', 'Geopelia_humeralis', 'Gymnorhina_tibicen', 'Homo_sapiens', 'Isoodon_macrourus', 'Lepus_europaeus', 'Macropus_giganteus', 'Menura_novaehollandiae', 'Mus_musculus', 'Oryctolagus_cuniculus', 'Perameles_nasuta', 'Pitta_versicolor', 'Rattus', 'Rattus_fuscipes', 'Rattus_rattus', 'Strepera_graculina', 'Sus_scrofa', 'Tachyglossus_aculeatus', 'Thylogale_stigmatica', 'Trichosurus_caninus', 'Trichosurus_cunninghami', 'Trichosurus_vulpecula', 'Varanus_varius', 'Vombatus_ursinus', 'Vulpes_vulpes', 'Wallabia_bicolor', 'Canis_dingo', 'Capra_hircus', 'Casuarius_casuarius', 'Heteromyias_cinereifrons', 'Hypsiprymnodon_moschatus', 'Megapodius_reinwardt', 'Notamacropus_rufogriseus', 'Orthonyx_spaldingii', 'Uromys_caudimaculatus']

s3 = boto3.client('s3')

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


def detect_and_classify(image_path):
    detector_path = _get_detector_path()
    classifier = _get_classifier()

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

            t = transform(crop).unsqueeze(0).permute(0, 2, 3, 1).to(DEVICE)
            with torch.no_grad():
                logits = classifier(t)
                probs = torch.softmax(logits, dim=1)[0].cpu().numpy()

            best_idx = int(np.argmax(probs))
            species_found.append({
                'species': CLASSES[best_idx],
                'confidence': float(probs[best_idx]),
                'detection_conf': float(detection['conf']),
            })

    return species_found


def lambda_handler(event, context):
    try:
        record = event['Records'][0]
        bucket = record['s3']['bucket']['name']
        key = urllib.parse.unquote_plus(record['s3']['object']['key'])
        print(f'Processing s3://{bucket}/{key}')

        local_image = f'/tmp/{os.path.basename(key)}'
        s3.download_file(bucket, key, local_image)

        species = detect_and_classify(local_image)
        print(f'Detected species: {species}')

        if os.path.exists(local_image):
            os.remove(local_image)

        return {
            'statusCode': 200,
            'body': json.dumps({
                'key': key,
                'species': species,
            })
        }

    except Exception as e:
        print(f'Error: {str(e)}')
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }