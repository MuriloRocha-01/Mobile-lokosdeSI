import os
from pathlib import Path

# Dados em nuvem: o banco é o Postgres (DATABASE_URL) e os arquivos ficam no Supabase Storage
# (ver blobs.py). Nada depende de um HD ou de uma pasta fixa do computador.
#
# DATABASE_FILE só vale como reserva para desenvolvimento/testes, quando DATABASE_URL não existe:
# sem ela e sem DATABASE_FILE, o SQLite vai para a pasta do app no SSD do usuário.
# Pasta do app no SSD do usuário (só desenvolvimento local: segredos e SQLite de reserva).
_LOCAL_APPDATA = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
DATABASE_FILE = Path(os.environ.get("DATABASE_FILE", _LOCAL_APPDATA / "MinhaNuvem" / "dev-database.db")).resolve()

# Banco externo (Postgres, ex.: Supabase). Se DATABASE_URL existir, ele é usado no lugar do SQLite acima.
# Aceita postgres://, postgresql:// ou postgresql+psycopg://.
_raw_url = os.environ.get("DATABASE_URL", "").strip()
for _prefix in ("postgres://", "postgresql://"):
    if _raw_url.startswith(_prefix):
        _raw_url = "postgresql+psycopg://" + _raw_url[len(_prefix):]
DATABASE_URL = _raw_url

# Login (JWT). O segredo que assina os tokens é gerado ao acaso na primeira execução e guardado
# neste arquivo, no computador. Em servidor hospedado e nos testes use a variável JWT_SECRET.
JWT_SECRET_FILE = Path(
    os.environ.get("JWT_SECRET_FILE", _LOCAL_APPDATA / "MinhaNuvem" / "jwt_secret")
).resolve()
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.environ.get("JWT_EXPIRE_MINUTES", str(24 * 60)))  # 24 h

# Chave que criptografa segredos guardados no banco (hoje: o token do GitHub). Em servidor hospedado
# defina SECRETS_KEY (uma chave Fernet) e JWT_SECRET no painel: o disco do host é apagado a cada
# reinício, e sem elas a chave gerada em arquivo se perderia (todos teriam de salvar o token de novo).
SECRETS_KEY_FILE = Path(
    os.environ.get("SECRETS_KEY_FILE", _LOCAL_APPDATA / "MinhaNuvem" / "secrets.key")
).resolve()

# Espaço das contas convidadas: os anexos e imagens ficam no armazenamento em nuvem (blobs.py).
# Limite de espaço de cada convidado (para um amigo não encher o armazenamento). Variável: GUEST_QUOTA_GB.
GUEST_QUOTA_BYTES = int(float(os.environ.get("GUEST_QUOTA_GB", "10")) * 1024**3)

# Onde o servidor escuta. O padrão (só este computador) é o mais seguro: para outros PCs chegarem
# nele use o Tailscale ("tailscale serve"), que o publica só para a sua rede privada, com HTTPS.
API_HOST = os.environ.get("API_HOST", "127.0.0.1")
API_PORT = int(os.environ.get("API_PORT", "8000"))

# Atualizações do app (instalador, latest.yml, APK e mobile.json) ficam no armazenamento em nuvem, em updates/<arquivo>.

# API do GitHub. Só muda em testes (um servidor de mentira local); o token só é enviado para cá.
GITHUB_API_URL = os.environ.get("GITHUB_API_URL", "https://api.github.com").rstrip("/")

# Só para trazer os dados de um PC para um servidor novo (ver migrate_routes.py): sem esta variável
# configurada, a rota de migração nem é registrada. Tire-a do servidor depois de usar uma vez.
MIGRATION_TOKEN = os.environ.get("MIGRATION_TOKEN", "")
