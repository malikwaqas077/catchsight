/* Depthwise convolution for training on an old CPU, where PyTorch loops over channels slowly. Padding is k/2.
   cc -O3 -march=native -ffast-math -shared -fPIC dw.c -o build/dw.so */
#define ROWS(k, s, p, H, OH) for (int ky = 0; ky < k; ky++) for (int oy = 0; oy < OH; oy++) { int y = oy * s + ky - p; if (y < 0 || y >= H) continue;
static void span(int kx, int p, int s, int W, int OW, int *a, int *b) {
    int lo = p - kx, hi = W - 1 + p - kx;
    *a = lo > 0 ? (lo + s - 1) / s : 0;
    *b = hi / s + 1 < OW ? hi / s + 1 : OW;
}
#define PLANES for (int n = 0; n < N; n++) for (int c = 0; c < C; c++) { \
    const long i0 = ((long)n * C + c) * H * W, o0 = ((long)n * C + c) * OH * OW; const int w0 = c * k * k;
#define INNER(body) for (int kx = 0; kx < k; kx++) { int a, b; span(kx, p, s, W, OW, &a, &b); const int d = kx - p; body }

void dw_forward(const float *restrict x, const float *restrict w, float *restrict o, int N, int C, int H, int W, int OH, int OW, int k, int s) {
    const int p = k / 2;
    for (long i = 0; i < (long)N * C * OH * OW; i++) o[i] = 0;
    PLANES ROWS(k, s, p, H, OH)
        float *restrict q = o + o0 + (long)oy * OW; const float *restrict r = x + i0 + (long)y * W;
        INNER(const float v = w[w0 + ky * k + kx];
              if (s == 1) for (int t = a; t < b; t++) q[t] += v * r[t + d];
              else for (int t = a; t < b; t++) q[t] += v * r[t * s + d];)
    }}
}
void dw_backward(const float *restrict x, const float *restrict w, const float *restrict g, float *restrict gx, float *restrict gw,
                 int N, int C, int H, int W, int OH, int OW, int k, int s) {
    const int p = k / 2;
    for (long i = 0; i < (long)N * C * H * W; i++) gx[i] = 0;
    for (int i = 0; i < C * k * k; i++) gw[i] = 0;
    PLANES ROWS(k, s, p, H, OH)
        const float *restrict q = g + o0 + (long)oy * OW; const float *restrict r = x + i0 + (long)y * W; float *restrict z = gx + i0 + (long)y * W;
        INNER(const float v = w[w0 + ky * k + kx]; float sum = 0;
              if (s == 1) for (int t = a; t < b; t++) { z[t + d] += v * q[t]; sum += q[t] * r[t + d]; }
              else for (int t = a; t < b; t++) { z[t * s + d] += v * q[t]; sum += q[t] * r[t * s + d]; }
              gw[w0 + ky * k + kx] += sum;)
    }}
}
