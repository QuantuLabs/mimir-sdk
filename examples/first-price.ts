import { getPrice } from "@quantulabs/mimir-sdk";
const price = await getPrice("SOL");
console.log(price.ticker, price.price, price.quote, price.status);
