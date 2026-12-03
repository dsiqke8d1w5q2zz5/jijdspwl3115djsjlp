// Derived public feeds. Keep the legacy bundle for older clients.
const fs=require('fs'),path=require('path');
function split(feed){if(feed.schema!==1||!Array.isArray(feed.listings)||!Array.isArray(feed.sources))throw Error('Invalid public feed');const {inventoryTransactions,...buyers}=feed;const files={'buyer-listings.json':buyers};if(inventoryTransactions){if(inventoryTransactions.schema!==1||!Array.isArray(inventoryTransactions.listings))throw Error('Invalid official feed');files['inventory-transactions.json']=inventoryTransactions;}return files;}
function write(feed,dir){for(const [name,data] of Object.entries(split(feed)))fs.writeFileSync(path.join(dir,name),JSON.stringify(data));}
module.exports={split,write};
if(require.main===module){const file=process.argv[2]||path.resolve(__dirname,'../../data/buyer-feed.json');write(JSON.parse(fs.readFileSync(file,'utf8')),path.dirname(file));}
