# Fonctions pour parler au stockage objet (RustFS, compatible S3)
import boto3
from botocore.client import Config
from app.core import config

_client = None


def client():
    global _client
    if _client is None:
        _client = boto3.client(
            "s3",
            endpoint_url=config.S3_ENDPOINT,
            aws_access_key_id=config.S3_ACCESS_KEY,
            aws_secret_access_key=config.S3_SECRET_KEY,
            region_name="us-east-1",
            config=Config(s3={"addressing_style": "path"}),
        )
    return _client


def ensure_bucket():
    names = [b["Name"] for b in client().list_buckets()["Buckets"]]
    if config.BUCKET not in names:
        client().create_bucket(Bucket=config.BUCKET)


def upload_file(local_path, key):
    client().upload_file(local_path, config.BUCKET, key)


def list_objects(prefix):
    """Retourne la liste des objets (key, size) sous un préfixe."""
    result = []
    paginator = client().get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=config.BUCKET, Prefix=prefix):
        for obj in page.get("Contents", []):
            result.append({"key": obj["Key"], "size": obj["Size"]})
    return result


def delete_prefix(prefix):
    objects = list_objects(prefix)
    for i in range(0, len(objects), 1000):
        chunk = objects[i:i + 1000]
        client().delete_objects(Bucket=config.BUCKET, Delete={"Objects": [{"Key": o["key"]} for o in chunk]})
    return len(objects)
