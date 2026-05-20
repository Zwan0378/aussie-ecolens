FROM public.ecr.aws/lambda/python:3.12

RUN dnf install -y mesa-libGL && dnf clean all

RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

RUN pip install --no-cache-dir onnx==1.16.1

RUN pip install --no-cache-dir \
    boto3 \
    numpy \
    pillow \
    opencv-python-headless \
    matplotlib \
    scikit-learn \
    pandas \
    pyyaml \
    scipy \
    seaborn \
    tqdm \
    humanfriendly \
    jsonpickle \
    requests \
    fastquadtree \
    dill \
    send2trash \
    clipboard \
    "protobuf==3.20.1" \
    tensorboard \
    fire \
    ipython \
    psutil \
    thop \
    pytest

RUN pip install --no-cache-dir --no-deps megadetector ultralytics-yolov5==0.1.1 onnx2torch

COPY lambda_function.py ${LAMBDA_TASK_ROOT}/

CMD ["lambda_function.lambda_handler"]
