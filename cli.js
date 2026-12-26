const {plan} = require('./planner');
try {
  const input = require('node:fs').readFileSync(process.argv[2] || 0,'utf8');
  console.log(JSON.stringify(plan(JSON.parse(input)),null,2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
