// CatchSight camera program: runs on the ARM64 computer beside the camera.
// catchsight MODEL FRAMES.rgb PIXELS_MOVED THREADS OUT.wire [haul [reference]]     FRAMES: 384 x 320 RGB pictures one after another.
// Prints one line of JSON. OUT.wire holds the bytes for the gateway.
#include <onnxruntime_cxx_api.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <vector>

extern "C" {
#include "../core/catch.h"
}

static const int32_t MINIMUM[CS_KINDS] = {150, 270, 300, 350, 270, 0};         // mm, UK waters, North Sea
static const int32_t MARGIN = 10;
static const float PX_PER_CM = 12.40f * CS_W / 1232;

static void le(std::vector<uint8_t>& b, uint32_t v, int n) { while (n--) { b.push_back(uint8_t(v)); v >>= 8; } }
static void send(std::ofstream& out, int type, const std::vector<uint8_t>& body) {
    uint8_t f[80];
    out.write(reinterpret_cast<char*>(f), cs_frame(type, body.data(), int(body.size()), f));
}

int main(int argc, char** argv) {
    if (argc < 6) { std::fprintf(stderr, "usage: catchsight MODEL FRAMES.rgb PIXELS_MOVED THREADS OUT.wire [haul [reference]]\n"); return 2; }
    Ort::Env env(ORT_LOGGING_LEVEL_WARNING, "catchsight");
    Ort::SessionOptions options;
    options.SetIntraOpNumThreads(std::atoi(argv[4]));
    options.SetInterOpNumThreads(1);
    options.SetGraphOptimizationLevel(GraphOptimizationLevel::ORT_ENABLE_ALL);
    Ort::Session session(env, argv[1], options);
    const float moved = float(std::atof(argv[3]));
    const float reference = argc > 7 ? float(std::atof(argv[7])) : 0;            // detail of the clean, empty belt, measured at installation
    std::ifstream in(argv[2], std::ios::binary);
    std::ofstream out(argv[5], std::ios::binary);
    if (!in || !out) { std::fprintf(stderr, "cannot open the pictures or the output\n"); return 2; }

    std::vector<uint8_t> b;
    le(b, 77001, 4); le(b, 1798200000, 4); le(b, 550123, 4); le(b, uint32_t(-14321), 4); le(b, argc > 6 ? std::atoi(argv[6]) : 1, 2); le(b, MARGIN, 2);
    for (int32_t m : MINIMUM) le(b, m, 2);
    send(out, CS_HAUL_START, b);

    std::vector<uint8_t> rgb(CS_W * CS_H * 3), label(CS_GW * CS_GH);
    std::vector<cs_fish> fish(CS_FISH);
    std::vector<cs_catch> done(CS_FISH), all;
    static cs_belt belt;
    cs_belt_start(&belt, PX_PER_CM, MARGIN, MINIMUM);
    const auto memory = Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
    const int64_t shape[4] = {1, CS_H, CS_W, 3};
    const char* inputs[] = {"rgb"};
    const char* outputs[] = {"kind", "middle", "offset", "length"};
    auto picture = Ort::Value::CreateTensor<uint8_t>(memory, rgb.data(), rgb.size(), shape, 4);
    session.Run(Ort::RunOptions{nullptr}, inputs, &picture, 1, outputs, 4);     // the first run sets up memory
    std::vector<double> net, rest;
    size_t pictures_good = 0;
    using clock = std::chrono::steady_clock;
    auto ms = [](clock::time_point a, clock::time_point c) { return std::chrono::duration<double, std::milli>(c - a).count(); };
    auto keep = [&](int n) {
        for (int i = 0; i < n; i++) {
            const cs_catch& c = done[i];
            all.push_back(c);
            std::vector<uint8_t> f;
            le(f, uint32_t(c.id), 2); le(f, uint32_t(c.kind), 1); le(f, uint32_t(std::max(0, c.mm)), 2); le(f, uint32_t(std::min(255, c.seen)), 1);
            le(f, uint32_t(c.reason), 1); le(f, uint32_t(c.share), 1);
            send(out, CS_ONE_FISH, f);
        }
    };
    while (in.read(reinterpret_cast<char*>(rgb.data()), std::streamsize(rgb.size()))) {
        const auto t0 = clock::now();
        auto r = session.Run(Ort::RunOptions{nullptr}, inputs, &picture, 1, outputs, 4);
        const auto t1 = clock::now();
        const int n = cs_decode(r[0].GetTensorData<float>(), r[1].GetTensorData<float>(), r[2].GetTensorData<float>(), r[3].GetTensorData<float>(), label.data(), fish.data());
        int good = 1;
        if (reference > 0) { cs_health h; cs_check(rgb.data(), label.data(), reference, &h); good = h.light > 98 && h.blind < 0.25f; }
        pictures_good += good;
        keep(cs_belt_step(&belt, fish.data(), n, moved, good, done.data()));
        const auto t2 = clock::now();
        net.push_back(ms(t0, t1)); rest.push_back(ms(t1, t2));
    }
    keep(cs_belt_end(&belt, done.data()));
    b.clear(); le(b, 95, 2); le(b, net.empty() ? 0 : uint32_t(100 * pictures_good / net.size()), 1);
    send(out, CS_HAUL_END, b);
    if (net.empty()) { std::fprintf(stderr, "no pictures\n"); return 2; }

    std::sort(net.begin(), net.end()); std::sort(rest.begin(), rest.end());
    std::printf("{\"pictures\":%zu,\"threads\":%s,\"network_ms\":%.2f,\"network_p95_ms\":%.2f,\"rest_ms\":%.3f,\"fish\":[", net.size(), argv[4], net[net.size() / 2],
                net[net.size() * 95 / 100], rest[rest.size() / 2]);
    for (size_t i = 0; i < all.size(); i++) std::printf("%s[%d,%d,%d]", i ? "," : "", all[i].kind, all[i].mm, all[i].reason);
    std::printf("]}\n");
    return 0;
}
