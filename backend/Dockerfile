# Imagem de produção da API BuscaGrupo (Node 20).
FROM node:20-slim

WORKDIR /app

# Instala dependências primeiro (cache de camadas)
COPY package*.json ./
RUN npm ci --omit=dev

# Código
COPY src ./src

ENV NODE_ENV=production
# A porta é definida por PORT (Render/Railway/Azure injetam automaticamente)
EXPOSE 3001

CMD ["node", "src/server.js"]
