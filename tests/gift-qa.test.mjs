import test from 'node:test';
import assert from 'node:assert/strict';
import {runGiftQa} from '../src/gift-qa.mjs';
test('sandbox verifier refuses live credentials before any API or database call',async()=>{
 await assert.rejects(runGiftQa({GIFT_QA_ENABLED:'true',GIFT_QA_DB:{},DB:{},GIFT_STRIPE_QA_SECRET_KEY:'sk_live_fake'},1),/sandbox_only/);
});
test('sandbox verifier refuses the production database and stays inert when disabled',async()=>{
 const DB={};await assert.rejects(runGiftQa({GIFT_QA_ENABLED:'true',GIFT_QA_DB:DB,DB,GIFT_STRIPE_QA_SECRET_KEY:'sk_test_fake'},1),/sandbox_only/);
 await runGiftQa({GIFT_QA_ENABLED:'false'},1);
});
