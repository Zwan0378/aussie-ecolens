# GCP Backend

## Environment

Project:

aussie-ecolens-hanlin

Region:

australia-southeast1

Database:

Firestore Native Mode

Collection:

media

## Firestore Schema

Example document:

{
"type": "image",
"url": "...",
"thumbnail": "...",
"md5": "...",
"tags": {
"Sus_scrofa": 2,
"Felis_catus": 1
}
}

## Implemented Functions

### recent_media

Return all media documents from Firestore.

### query_species

Query media documents by species name.

Example:

GET /query/species?name=Sus_scrofa

## Deployment

Deploy example:

gcloud functions deploy query-species 
--gen2 
--runtime=python312 
--region=australia-southeast1 
--source=. 
--entry-point=query_species 
--trigger-http 
--allow-unauthenticated
