# OpenAI Model Configuration Guide

## Overview

The OpenAI model used for quote processing is now **fully configurable via environment variable**. You can easily switch between models without changing any code.

---

## Configuration

### Environment Variable

Add this to your `.env` file:

```bash
# OpenAI Model Selection (optional, defaults to gpt-4o if not specified)
OPENAI_MODEL=gpt-4o
```

**Default:** If not specified, the system will use `gpt-4o`

---

## Available Models

### 1. gpt-4o (Recommended) ⭐
**Configuration:**
```bash
OPENAI_MODEL=gpt-4o
```

**Specifications:**
- **Best for:** Production, maximum accuracy, JSON reliability
- **Input Cost:** $2.50 per 1M tokens
- **Output Cost:** $10.00 per 1M tokens
- **Max Output Tokens:** 16,384
- **Context Window:** 128k tokens
- **Speed:** Very Fast
- **JSON Reliability:** Excellent ✅
- **Accuracy:** Excellent ✅

**Estimated Cost per Quote:** $0.05-0.10

**Best for:**
- ✅ Production environments
- ✅ Maximum accuracy needed
- ✅ Complex quotes with many items
- ✅ Reliable JSON generation
- ✅ Best quote analysis quality

---

### 2. gpt-4o-mini (Cost-Effective)
**Configuration:**
```bash
OPENAI_MODEL=gpt-4o-mini
```

**Specifications:**
- **Best for:** Development, testing, cost savings
- **Input Cost:** $0.150 per 1M tokens
- **Output Cost:** $0.600 per 1M tokens
- **Max Output Tokens:** 16,384
- **Context Window:** 128k tokens
- **Speed:** Very Fast
- **JSON Reliability:** Good ⚠️
- **Accuracy:** Good ⚠️

**Estimated Cost per Quote:** $0.002-0.005

**Best for:**
- ✅ Development/testing environments
- ✅ Cost-sensitive applications
- ✅ Simple quotes
- ⚠️ May occasionally have JSON parsing errors

**Trade-off:** ~15-20x cheaper but slightly less reliable

---

### 3. gpt-4-turbo
**Configuration:**
```bash
OPENAI_MODEL=gpt-4-turbo
```

**Specifications:**
- **Best for:** Alternative to gpt-4o
- **Input Cost:** $10.00 per 1M tokens
- **Output Cost:** $30.00 per 1M tokens
- **Max Output Tokens:** 4,096
- **Context Window:** 128k tokens
- **Speed:** Fast
- **JSON Reliability:** Very Good
- **Accuracy:** Excellent

**Estimated Cost per Quote:** $0.15-0.25

**Note:** More expensive than gpt-4o with shorter output

---

### 4. gpt-3.5-turbo (Not Recommended)
**Configuration:**
```bash
OPENAI_MODEL=gpt-3.5-turbo
```

**Specifications:**
- **Best for:** Simple text tasks only
- **Input Cost:** $0.50 per 1M tokens
- **Output Cost:** $1.50 per 1M tokens
- **Max Output Tokens:** 4,096
- **Context Window:** 16k tokens
- **Speed:** Very Fast
- **JSON Reliability:** Poor ❌
- **Accuracy:** Moderate ⚠️

**Estimated Cost per Quote:** $0.01-0.02

**Warning:** ⚠️ Not recommended for quote processing due to:
- Lower accuracy in price analysis
- Frequent JSON parsing errors
- Limited context window
- Poor at following complex instructions

---

## Model Comparison Table

| Feature | gpt-4o | gpt-4o-mini | gpt-4-turbo | gpt-3.5-turbo |
|---------|--------|-------------|-------------|---------------|
| **Recommendation** | ⭐ Best | Cost-Effective | Alternative | Not Recommended |
| **Input Cost (per 1M)** | $2.50 | $0.150 | $10.00 | $0.50 |
| **Output Cost (per 1M)** | $10.00 | $0.600 | $30.00 | $1.50 |
| **Cost per Quote** | $0.05-0.10 | $0.002-0.005 | $0.15-0.25 | $0.01-0.02 |
| **JSON Reliability** | ✅ Excellent | ⚠️ Good | ✅ Very Good | ❌ Poor |
| **Accuracy** | ✅ Excellent | ⚠️ Good | ✅ Excellent | ⚠️ Moderate |
| **Max Output Tokens** | 16,384 | 16,384 | 4,096 | 4,096 |
| **Context Window** | 128k | 128k | 128k | 16k |
| **Speed** | Very Fast | Very Fast | Fast | Very Fast |
| **Production Ready** | ✅ Yes | ⚠️ Yes* | ✅ Yes | ❌ No |

*May have occasional JSON parsing errors

---

## Usage Examples

### Example 1: Production Setup (Best Quality)
```bash
# .env
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4o
NODE_ENV=production
PROCESS_MAX_FILE_SIZE=6000
```

**Use Case:** Production environment where quality matters most

---

### Example 2: Development Setup (Cost Control)
```bash
# .env
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4o-mini
NODE_ENV=development
PROCESS_MAX_FILE_SIZE=200
```

**Use Case:** Development/testing with cost control

---

### Example 3: Hybrid Approach
```bash
# .env.production
OPENAI_MODEL=gpt-4o

# .env.development
OPENAI_MODEL=gpt-4o-mini
```

**Use Case:** Use expensive model in production, cheap model in development

---

## How It Works

### Code Implementation

The OpenAI service reads the model from the environment variable on initialization:

```typescript
// src/common/services/openai.service.ts
constructor(private readonly configService: ConfigService) {
  // Get model from environment variable, default to gpt-4o
  this.model = this.configService.get<string>("OPENAI_MODEL") || "gpt-4o";
  this.logger.log(`OpenAI Service initialized with model: ${this.model}`);
}
```

### Model Usage

The model is used in two places:
1. **Quote Structuring** - Extracting data from the quote
2. **Quote Analysis** - Analyzing pricing and fairness

Both operations use the same model:
```typescript
const response = await this.openai.chat.completions.create({
  model: this.model,  // Dynamic from environment
  // ... other parameters
});
```

---

## Switching Models

### Option 1: Environment Variable (Recommended)

**Update your `.env` file:**
```bash
OPENAI_MODEL=gpt-4o-mini  # Change to desired model
```

**Restart the application:**
```bash
npm run build
npm run start:prod
```

---

### Option 2: Different Models per Environment

**Production (.env.production):**
```bash
OPENAI_MODEL=gpt-4o
```

**Development (.env.development):**
```bash
OPENAI_MODEL=gpt-4o-mini
```

**Staging (.env.staging):**
```bash
OPENAI_MODEL=gpt-4o
```

---

## Verification

### Check Logs

When the application starts, you'll see:
```
[OpenaiService] OpenAI Service initialized with model: gpt-4o
```

During processing, you'll see:
```
[OpenaiService] Structuring quote data using model: gpt-4o
[OpenaiService] Analyzing quote using model: gpt-4o
```

This confirms which model is being used.

---

## Cost Optimization Strategies

### Strategy 1: Development/Production Split
- **Development:** Use `gpt-4o-mini` for testing
- **Production:** Use `gpt-4o` for quality

**Savings:** ~95% in development costs

---

### Strategy 2: Tiered Service
- **Free Users:** `gpt-4o-mini`
- **Paid Users:** `gpt-4o`

**Implementation:** Requires code changes to select model based on user tier

---

### Strategy 3: Retry with Cheaper Model
- **First attempt:** `gpt-4o-mini`
- **If error:** Retry with `gpt-4o`

**Implementation:** Requires code changes for fallback logic

---

## Monitoring

### Check Model Usage in Logs
```bash
# View model being used
grep "OpenAI Service initialized" logs/*.log

# View processing calls
grep "Structuring quote data using model" logs/*.log
grep "Analyzing quote using model" logs/*.log
```

### OpenAI Dashboard
Monitor costs at: https://platform.openai.com/usage

Filter by model to see usage breakdown.

---

## Troubleshooting

### Issue: Model Not Changing

**Solution:**
1. Verify `.env` has `OPENAI_MODEL` set
2. Restart the application completely
3. Check logs for "OpenAI Service initialized with model: X"

---

### Issue: Invalid Model Name

**Error:**
```
OpenAI API error: The model 'gpt-5' does not exist
```

**Solution:**
Use a valid model name from the available models list

---

### Issue: JSON Parsing Errors with gpt-4o-mini

**Solution:**
Switch to `gpt-4o` for better JSON reliability:
```bash
OPENAI_MODEL=gpt-4o
```

---

## Recommendations

### For Production: ✅ Use gpt-4o
**Reasons:**
- Highest accuracy
- Best JSON reliability
- Fewer errors
- Best user experience
- Worth the extra cost

---

### For Development: ✅ Use gpt-4o-mini
**Reasons:**
- Much cheaper
- Good enough for testing
- Fast iterations
- Cost control

---

### Not Recommended: ❌ gpt-3.5-turbo
**Reasons:**
- Frequent JSON errors
- Lower accuracy
- Poor at following complex instructions
- Small context window

---

## Future-Proofing

### When New Models Are Released

**Example: GPT-5**
```bash
OPENAI_MODEL=gpt-5  # When available
```

The system will automatically use the new model without code changes!

---

## Summary

✅ **Fully Dynamic:** Model configured via `OPENAI_MODEL` environment variable
✅ **No Code Changes:** Switch models without touching code
✅ **Default:** Uses `gpt-4o` if not specified
✅ **Logging:** Logs which model is being used
✅ **Cost Control:** Easy to switch for development vs production
✅ **Future-Proof:** Works with any OpenAI model

---

## Quick Reference

```bash
# Best quality (Production)
OPENAI_MODEL=gpt-4o

# Best value (Development)
OPENAI_MODEL=gpt-4o-mini

# Alternative
OPENAI_MODEL=gpt-4-turbo

# Not recommended
OPENAI_MODEL=gpt-3.5-turbo
```

**After changing, always restart:**
```bash
npm run build
npm run start:prod
```

