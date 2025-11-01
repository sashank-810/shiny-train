import torch

def export_torchscript(model, sample, path="outputs/exports/deepr_eta.ts"):
    model.eval()
    with torch.no_grad():
        traced = torch.jit.trace(model, sample)
        traced.save(path)
    return path

def export_onnx(model, sample, path="outputs/exports/deepr_eta.onnx"):
    model.eval()
    torch.onnx.export(model, sample, path,
                      input_names=["feat_ids","calib_id","re_eta"],
                      output_names=["eta","residual","bias"],
                      opset_version=17, dynamic_axes=None)
    return path
