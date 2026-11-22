# Aussie EcoLens — ML Model

This folder holds the species-detection pipeline that runs inside **Lambda B**
(`process-image`). This README covers what the model does and how to run it **locally** for
development; to deploy it as the Lambda B container, see
[../Backend-README.md](../Backend-README.md).

## What it does

A two-stage pipeline:

1. **Detect** — MegaDetector (`mdv5a.pt`) finds animals in an image and returns bounding boxes.
2. **Classify** — each detection is cropped and passed to a fine-tuned SpeciesNet classifier
   (`model.pt`), which labels it with one of the supported Australian species (see
   `labels.txt`).

Inside Lambda B the same pipeline also builds a thumbnail, deduplicates by MD5, and — for
videos — samples one frame per second before detecting.

## Files

```
lambda_function.py   Lambda B handler (S3-trigger pipeline + query-by-image inference)
batch.py             local demo of the detect → crop → classify pipeline
Dockerfile           Lambda B container build
config.yaml          local pipeline parameters (paths, LOWER_CONF, SNIP_SIZE)
labels.txt           supported species classes
test_process_video.py  unit test for video frame tag counting (no AWS or model needed)
```

## Run locally

Requires Python 3.12. Install the dependencies, then place the two model weight files
(`mdv5a.pt`, `model.pt`) in this folder and put some camera-trap images in an `images/` folder
here (neither is committed):

```bash
python -m pip install megadetector tqdm
python -m pip install onnx2torch
python batch.py
```

`batch.py` runs MegaDetector over `./images/`, crops the detections, classifies them, and
writes the results (`mg_detections.json` plus cropped images). Parameters come from
`config.yaml` and can be overridden by environment variables of the same name (`LOWER_CONF`,
`SNIP_SIZE`, …).

## Swapping the model

The model files are configuration, not code. Locally they are the `mdv5a.pt` / `model.pt` files
in this folder; in Lambda B they are S3 objects selected by the `DETECTOR_KEY` /
`CLASSIFIER_KEY` environment variables — so a newer model can be dropped in without changing
the source.
