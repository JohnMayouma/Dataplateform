"""Serveur de développement du frontend (Python standard, aucune dépendance).

Il sert les fichiers HTML/CSS/JS et transmet les appels à l'API (/sources, /storage, /query, /benchmarks)
au backend FastAPI, pour que le frontend fonctionne sans être servi par le backend.

    python3 dev-server.py                 # http://localhost:5173, API sur http://localhost:8000
    python3 dev-server.py --port 3000 --api http://localhost:8000
"""
import argparse
import http.server
import os
import urllib.error
import urllib.request

API_PREFIXES = ("/sources", "/storage", "/query", "/benchmarks", "/auth", "/users", "/settings", "/system", "/activity", "/dashboard", "/docs", "/openapi.json")
FRONTEND_DIR = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    api_url = "http://localhost:8000"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FRONTEND_DIR, **kwargs)

    def is_api(self):
        return self.path.startswith(API_PREFIXES)

    def proxy(self):
        """Transmet la requête au backend et renvoie sa réponse telle quelle."""
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        request = urllib.request.Request(self.api_url + self.path, data=body, method=self.command)
        for header in ("Content-Type", "Cookie"):     # le cookie porte la session de connexion
            if self.headers.get(header):
                request.add_header(header, self.headers[header])
        cookies = []
        try:
            with urllib.request.urlopen(request, timeout=300) as response:
                status, content = response.status, response.read()
                content_type = response.headers.get("Content-Type", "application/json")
                cookies = response.headers.get_all("Set-Cookie") or []
        except urllib.error.HTTPError as e:            # erreur renvoyée par l'API (400, 401, 404...)
            status, content = e.code, e.read()
            content_type = e.headers.get("Content-Type", "application/json")
            cookies = e.headers.get_all("Set-Cookie") or []
        except urllib.error.URLError:                  # backend éteint
            status, content_type = 502, "application/json"
            content = b'{"detail": "API injoignable : lancez le backend (docker compose up -d)"}'
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        for cookie in cookies:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.is_api():
            self.proxy()
        elif self.path in ("/", "/ui", "/ui/"):
            self.path = "/index.html"
            super().do_GET()
        else:
            super().do_GET()

    def do_POST(self):
        self.proxy()

    def do_DELETE(self):
        self.proxy()

    def do_PUT(self):
        self.proxy()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")   # toujours la dernière version des fichiers
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Serveur de développement du frontend")
    parser.add_argument("--port", type=int, default=5173)
    parser.add_argument("--api", default="http://localhost:8000", help="adresse du backend FastAPI")
    args = parser.parse_args()
    Handler.api_url = args.api.rstrip("/")
    print("Frontend : http://localhost:%d   (API : %s)   Ctrl+C pour arrêter" % (args.port, Handler.api_url))
    http.server.ThreadingHTTPServer(("", args.port), Handler).serve_forever()
