FROM node:20-alpine

WORKDIR /app

COPY package.json yarn.lock* ./
RUN yarn install --network-timeout 300000

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_PUBLIC_RELAYER_API_URL=http://localhost:3001

RUN yarn build

EXPOSE 3000

CMD ["yarn", "start"]
