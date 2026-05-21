FROM node:20-alpine

RUN apk add --no-cache curl python3 make g++

WORKDIR /app

COPY package.json ./
RUN yarn install --network-timeout 300000

COPY . .
RUN npx hardhat compile

EXPOSE 8545

CMD ["npx", "hardhat", "node", "--hostname", "0.0.0.0"]
