from google.cloud import firestore

db = firestore.Client()

docs = db.collection("media").stream()

for doc in docs:
    print(doc.id)
    print(doc.to_dict())