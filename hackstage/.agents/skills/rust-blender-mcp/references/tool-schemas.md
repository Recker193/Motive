# Tool schemas (rust-blender-mcp)

Nu inventa argumente. Schema reală se ia de la:

    GET /api/blender/tools

Răspunsul conține lista tool-urilor și schema argumentelor (nume, tip, obligatoriu/opțional).

## Formă generală apel

    POST /api/blender/call
    Content-Type: application/json

    {"tool": "<nume_tool>", "args": { ... }}

## Exemplu (creare cub)

1. Citește schema:

    GET /api/blender/tools  ->  găsește tool-ul "object" și câmpurile sale.

2. Completează `args` exact conform schemei. Exemplu structural (umple câmpurile
   reale din schema, nu presupune nume):

    {"tool": "object", "args": {}}

Nu hardcoda argumente în cod sau în prompt-uri; re-citește schema când
tool-ul se schimbă.
