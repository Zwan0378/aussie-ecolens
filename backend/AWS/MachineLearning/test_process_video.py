"""Standalone unit test for the tutor's "max per-frame count" ruling.

Runs without AWS / GCP / the ML model — directly exercises the math inside the
fixed `process_video` by monkey-patching the helpers it calls. Each scenario
states the expected tag counts after downstream `tags_from_species_list` runs
on the returned list (the canonical Firestore output).

Run:  python backend/AWS/MachineLearning/test_process_video.py
"""

import sys
import os
import types

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def _install_stubs():
    """Stub the heavy deps so we can import lambda_function without AWS / ML.

    Python's `import a.b` requires both `a` AND `a.b` in sys.modules with `a.b`
    also reachable as an attribute on `a`. So for every dotted name we stub the
    parents too.
    """
    transforms_stub = types.SimpleNamespace(
        Compose=lambda *a, **k: (lambda x: x),
        Resize=lambda *a, **k: None,
        ToTensor=lambda *a, **k: None,
    )
    torchvision_stub = types.SimpleNamespace(transforms=transforms_stub)

    pil_image_stub = types.SimpleNamespace(open=lambda *a, **k: None, BILINEAR=2)
    pil_stub = types.SimpleNamespace(Image=pil_image_stub)

    run_detector_batch_stub = types.SimpleNamespace(
        load_and_run_detector_batch=lambda **k: [],
    )
    megadetector_detection_stub = types.SimpleNamespace(
        run_detector_batch=run_detector_batch_stub,
    )
    megadetector_stub = types.SimpleNamespace(detection=megadetector_detection_stub)

    torch_stub = types.SimpleNamespace(
        cuda=types.SimpleNamespace(is_available=lambda: False),
        no_grad=lambda: __import__('contextlib').nullcontext(),
        softmax=lambda *a, **k: None,
        load=lambda *a, **k: None,
    )

    cv2_stub = types.SimpleNamespace(
        VideoCapture=lambda *a, **k: None,
        CAP_PROP_FPS=5,
        imwrite=lambda *a, **k: True,
    )

    boto3_stub = types.SimpleNamespace(client=lambda *a, **k: None)
    numpy_stub = types.SimpleNamespace(argmax=lambda x: 0)

    fake = {
        'boto3': boto3_stub,
        'cv2': cv2_stub,
        'torch': torch_stub,
        'torchvision': torchvision_stub,
        'torchvision.transforms': transforms_stub,
        'PIL': pil_stub,
        'PIL.Image': pil_image_stub,
        'numpy': numpy_stub,
        'megadetector': megadetector_stub,
        'megadetector.detection': megadetector_detection_stub,
        'megadetector.detection.run_detector_batch': run_detector_batch_stub,
    }
    for name, mod in fake.items():
        if name not in sys.modules:
            sys.modules[name] = mod


_install_stubs()

import lambda_function as lf


def run_scenario(name, frames_results, expected_tags):
    """Drive the fixed process_video math by stubbing the bits that need files
    or ML, then check the resulting tag counts match the tutor's ruling."""
    saved_extract = lf.extract_video_frames
    saved_detect = lf.detect_and_classify
    saved_remove = os.remove

    pseudo_frames = [f'/tmp/frame_{i}.jpg' for i in range(len(frames_results))]
    lf.extract_video_frames = lambda _: pseudo_frames
    by_frame = dict(zip(pseudo_frames, frames_results))
    lf.detect_and_classify = lambda path: by_frame[path]
    os.remove = lambda *_a, **_k: None  # pseudo frames don't exist

    try:
        species_list = lf.process_video('dummy.mp4')
    finally:
        lf.extract_video_frames = saved_extract
        lf.detect_and_classify = saved_detect
        os.remove = saved_remove

    tags = {}
    for item in species_list:
        sp = item['species']
        tags[sp] = tags.get(sp, 0) + 1

    ok = tags == expected_tags
    flag = 'PASS' if ok else 'FAIL'
    print(f'[{flag}] {name}')
    print(f'       returned list length     = {len(species_list)}')
    print(f'       tags_from_species_list   = {tags}')
    print(f'       tutor-ruling expectation = {expected_tags}')
    if not ok:
        print('       MISMATCH')
    return ok


def main():
    """The tutor's authoritative ruling: tag count for a species in a video is
    the MAXIMUM per-frame box count of that species across all extracted frames."""
    results = []

    # 1. Tutor's worked example. Frame 1 = 4 wild boars, frame 2 = 1 wild boar
    #    => Sus_scrofa = 4
    results.append(run_scenario(
        "Tutor's worked example: Sus_scrofa 4 + 1 -> 4",
        frames_results=[
            [{'species': 'Sus_scrofa', 'confidence': 0.95, 'detection_conf': 0.95}] * 4,
            [{'species': 'Sus_scrofa', 'confidence': 0.90, 'detection_conf': 0.90}] * 1,
        ],
        expected_tags={'Sus_scrofa': 4},
    ))

    # 2. Mixed species; max per species computed independently
    #    frame1: wombat=2 + kangaroo=1
    #    frame2: wombat=1 + kangaroo=3
    #    => {wombat: 2, kangaroo: 3}
    results.append(run_scenario(
        'Mixed species - per-species max independent',
        frames_results=[
            [{'species': 'wombat', 'confidence': 0.8, 'detection_conf': 0.8}] * 2 +
            [{'species': 'kangaroo', 'confidence': 0.7, 'detection_conf': 0.7}] * 1,
            [{'species': 'wombat', 'confidence': 0.7, 'detection_conf': 0.7}] * 1 +
            [{'species': 'kangaroo', 'confidence': 0.6, 'detection_conf': 0.6}] * 3,
        ],
        expected_tags={'wombat': 2, 'kangaroo': 3},
    ))

    # 3. A species absent from frame 1 then peaks in frame 2
    results.append(run_scenario(
        'Late arrival: cassowary appears only in frame 3 with count 2',
        frames_results=[
            [{'species': 'wombat', 'confidence': 0.8, 'detection_conf': 0.8}],
            [{'species': 'wombat', 'confidence': 0.7, 'detection_conf': 0.7}],
            [{'species': 'wombat', 'confidence': 0.6, 'detection_conf': 0.6}] +
            [{'species': 'cassowary', 'confidence': 0.95, 'detection_conf': 0.95}] * 2,
        ],
        expected_tags={'wombat': 1, 'cassowary': 2},
    ))

    # 4. Zero extracted frames - empty result, no crash
    results.append(run_scenario(
        'Empty video / no frames extracted',
        frames_results=[],
        expected_tags={},
    ))

    # 5. Frames present but zero detections
    results.append(run_scenario(
        'Frames extracted but ML detects nothing',
        frames_results=[[], [], []],
        expected_tags={},
    ))

    # 6. Same per-frame count repeated - still max
    results.append(run_scenario(
        'Stable count: wombat=3 in every frame -> 3',
        frames_results=[
            [{'species': 'wombat', 'confidence': c, 'detection_conf': c}] * 3
            for c in (0.9, 0.8, 0.7, 0.6, 0.5)
        ],
        expected_tags={'wombat': 3},
    ))

    print('-' * 60)
    print(f'{sum(results)}/{len(results)} scenarios passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
