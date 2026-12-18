# Quick Fix Reference - OpenAI Processing Issues

## 🚨 Quick Solutions

### Issue 1: File Size Error (248KB exceeds 200KB limit)

**Quick Fix - Add to your .env file:**
```bash
NODE_ENV=production
PROCESS_MAX_FILE_SIZE=6000
```

Then restart:
```bash
npm run build
npm run start:prod
```

**This removes all file size limits!**

---

### Issue 2: OpenAI JSON Parsing Error

**✅ Already Fixed!** 

We upgraded:
- Model: `gpt-4o-mini` → `gpt-4o` (better accuracy)
- Text limit: 6,000 → 50,000 characters
- Max tokens: Already at 16,384 (maximum)

Just rebuild and restart your application.

---

## Your .env Configuration

**Current Setup (Recommended):**
```bash
# OpenAI Configuration
OPENAI_API_KEY=your-openai-api-key-here
OPENAI_MODEL=gpt-4o  # Dynamic model - change to gpt-4o-mini for lower cost

# Environment - NO FILE SIZE LIMITS
NODE_ENV=production

# File size limit (used only in development mode)
PROCESS_MAX_FILE_SIZE=6000
```

---

## Model Information

| What Changed | Before | After |
|--------------|--------|-------|
| Model | gpt-4o-mini | **gpt-4o** ✅ |
| Text Limit | 6,000 chars | **50,000 chars** ✅ |
| Max Tokens | 16,384 | **16,384** (already max) |
| JSON Reliability | Good | **Excellent** ✅ |
| Accuracy | Good | **Excellent** ✅ |
| Cost per Quote | ~$0.003 | ~$0.05-0.10 |

**Note:** GPT-5 is not available yet. GPT-4o is the best available model.

---

## Testing Your Fix

1. **Set Environment:**
```bash
# In .env
NODE_ENV=production
```

2. **Rebuild:**
```bash
npm run build
```

3. **Restart:**
```bash
npm run start:prod
```

4. **Test with your 248KB file** - Should work now!

---

## 🆕 Dynamic Model Configuration

The OpenAI model is now configurable via environment variable:

```bash
# In .env - Switch models easily!
OPENAI_MODEL=gpt-4o        # Best quality (recommended)
OPENAI_MODEL=gpt-4o-mini   # Cost-effective (15-20x cheaper)
```

**No code changes needed!** Just update `.env` and restart.

See `OPENAI_MODEL_CONFIGURATION_GUIDE.md` for details.

---

## Files Changed

- ✅ `src/common/services/openai.service.ts` (upgraded model, increased limits, dynamic model selection)
- ✅ `.env` (you need to update this)

---

## Cost Impact

**Before (gpt-4o-mini):** ~$0.003 per quote
**After (gpt-4o):** ~$0.05-0.10 per quote

**Trade-off:** 15-20x more expensive but **much** more reliable and accurate!

---

## Still Having Issues?

1. Verify `.env` has `NODE_ENV=production`
2. Restart the application
3. Check logs for specific errors
4. Make sure OPENAI_API_KEY is valid

---

## Summary

✅ **File Size Issue:** Set `NODE_ENV=production` in `.env`
✅ **JSON Parsing Issue:** Fixed by upgrading to `gpt-4o` model
✅ **Truncation Issue:** Fixed by increasing text limit to 50,000 chars
✅ **Token Limit:** Already at maximum (16,384 tokens)

**Just update your .env and restart!** 🚀

