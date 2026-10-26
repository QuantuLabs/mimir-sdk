import { getPrice } from "@quantulabs/mimir-sdk";
const price = await getPrice("COLA");
console.log(price.ticker, price.price, price.quote, price.status, `live=${price.live}`);
