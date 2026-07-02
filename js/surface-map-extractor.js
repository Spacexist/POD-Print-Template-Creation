const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function boxBlur(values, width, height, radius) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return new Float32Array(values);

  const horizontal = new Float32Array(values.length);
  const output = new Float32Array(values.length);

  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = -r; x <= r; x += 1) {
      sum += values[y * width + clamp(x, 0, width - 1)];
    }
    for (let x = 0; x < width; x += 1) {
      horizontal[y * width + x] = sum / (r * 2 + 1);
      sum -= values[y * width + clamp(x - r, 0, width - 1)];
      sum += values[y * width + clamp(x + r + 1, 0, width - 1)];
    }
  }

  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -r; y <= r; y += 1) {
      sum += horizontal[clamp(y, 0, height - 1) * width + x];
    }
    for (let y = 0; y < height; y += 1) {
      output[y * width + x] = sum / (r * 2 + 1);
      sum -= horizontal[clamp(y - r, 0, height - 1) * width + x];
      sum += horizontal[clamp(y + r + 1, 0, height - 1) * width + x];
    }
  }
  return output;
}

function estimateColorInvariantShading(source, width, height) {
  const pixelCount = width * height;
  const chromaSteps = 16;
  const binCount = chromaSteps * chromaSteps;
  const bins = new Uint16Array(pixelCount);
  const logLuminance = new Float32Array(pixelCount);
  const binSums = new Float64Array(binCount);
  const binSamples = new Uint32Array(binCount);
  let globalSum = 0;

  for (let pixel = 0, index = 0; index < pixelCount; index += 1, pixel += 4) {
    const red = source.data[pixel];
    const green = source.data[pixel + 1];
    const blue = source.data[pixel + 2];
    const channelSum = Math.max(1, red + green + blue);
    const redBin = clamp(Math.floor((red / channelSum) * chromaSteps), 0, chromaSteps - 1);
    const greenBin = clamp(Math.floor((green / channelSum) * chromaSteps), 0, chromaSteps - 1);
    const bin = greenBin * chromaSteps + redBin;
    const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    const logValue = Math.log(luminance + 1);

    bins[index] = bin;
    logLuminance[index] = logValue;
    binSums[bin] += logValue;
    binSamples[bin] += 1;
    globalSum += logValue;
  }

  const minimumSamples = Math.max(16, Math.round(pixelCount * 0.00003));
  const globalMean = globalSum / pixelCount;
  const binMeans = new Float32Array(binCount);

  for (let bin = 0; bin < binCount; bin += 1) {
    if (binSamples[bin] >= minimumSamples) {
      binMeans[bin] = binSums[bin] / binSamples[bin];
      continue;
    }

    const sourceX = bin % chromaSteps;
    const sourceY = Math.floor(bin / chromaSteps);
    let nearestMean = globalMean;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let candidate = 0; candidate < binCount; candidate += 1) {
      if (binSamples[candidate] < minimumSamples) continue;
      const candidateX = candidate % chromaSteps;
      const candidateY = Math.floor(candidate / chromaSteps);
      const distance = (candidateX - sourceX) ** 2 + (candidateY - sourceY) ** 2;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestMean = binSums[candidate] / binSamples[candidate];
      }
    }
    binMeans[bin] = nearestMean;
  }

  const shading = new Float32Array(pixelCount);
  for (let index = 0; index < pixelCount; index += 1) {
    shading[index] = clamp(logLuminance[index] - binMeans[bins[index]], -1.1, 1.1);
  }
  return shading;
}

export function extractTemplateMaps(productImage, options = {}) {
  const width = productImage.naturalWidth || productImage.width;
  const height = productImage.naturalHeight || productImage.height;
  const productCanvas = makeCanvas(width, height);
  const context = productCanvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(productImage, 0, 0, width, height);

  const source = context.getImageData(0, 0, width, height);
  const rawShading = estimateColorInvariantShading(source, width, height);
  const blurRadius = Math.max(1, Number(options.blur ?? 2));
  const cleanShading = boxBlur(rawShading, width, height, blurRadius);
  const shadowShading = boxBlur(cleanShading, width, height, blurRadius * 1.5);
  const contrast = Number(options.contrast ?? 145) / 100;

  const displacementCanvas = makeCanvas(width, height);
  const displacementContext = displacementCanvas.getContext("2d");
  const displacementImage = displacementContext.createImageData(width, height);
  const shadowCanvas = makeCanvas(width, height);
  const shadowContext = shadowCanvas.getContext("2d");
  const shadowImage = shadowContext.createImageData(width, height);
  const specularCanvas = makeCanvas(width, height);
  const specularContext = specularCanvas.getContext("2d");
  const specularImage = specularContext.createImageData(width, height);

  for (let index = 0, pixel = 0; index < cleanShading.length; index += 1, pixel += 4) {
    const displacement = clamp(128 + cleanShading[index] * 62 * contrast, 32, 224);
    const shadow = clamp(189 + shadowShading[index] * 72, 82, 224);
    const rawSpecular = cleanShading[index] > 0 ? cleanShading[index] * 128 * contrast : 0;
    const specular = clamp(rawSpecular, 0, 255);

    displacementImage.data[pixel] = displacement;
    displacementImage.data[pixel + 1] = displacement;
    displacementImage.data[pixel + 2] = displacement;
    displacementImage.data[pixel + 3] = 255;

    shadowImage.data[pixel] = shadow;
    shadowImage.data[pixel + 1] = shadow;
    shadowImage.data[pixel + 2] = shadow;
    shadowImage.data[pixel + 3] = 255;

    specularImage.data[pixel] = specular;
    specularImage.data[pixel + 1] = specular;
    specularImage.data[pixel + 2] = specular;
    specularImage.data[pixel + 3] = 255;
  }

  displacementContext.putImageData(displacementImage, 0, 0);
  shadowContext.putImageData(shadowImage, 0, 0);
  specularContext.putImageData(specularImage, 0, 0);
  return { productCanvas, displacementCanvas, shadowCanvas, specularCanvas };
}
