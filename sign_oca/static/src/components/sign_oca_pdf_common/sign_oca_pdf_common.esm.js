/** @odoo-module QWeb **/
import { _t } from "@web/core/l10n/translation";
import { Component, onMounted, onWillStart, onWillUnmount, useRef } from "@odoo/owl";
import { AlertDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { renderToString } from "@web/core/utils/render";
import { useService } from "@web/core/utils/hooks";

export default class SignOcaPdfCommon extends Component {
    setup() {
        super.setup(...arguments);
        this.orm = useService("orm");
        this.field_template = "sign_oca.sign_iframe_field";
        this.pdf_url = this.getPdfUrl();
        this.viewer_url = "/web/static/lib/pdfjs/web/viewer.html?file=" + this.pdf_url;
        this.iframe = useRef("sign_oca_iframe");
        var iframeResolve = "";
        var iframeReject = "";
        this.iframeLoaded = new Promise(function (resolve, reject) {
            iframeResolve = resolve;
            iframeReject = reject;
        });
        this.items = {};
        onWillUnmount(() => {
            clearTimeout(this.reviewFieldsTimeout);
        });
        this.iframeLoaded.resolve = iframeResolve;
        this.iframeLoaded.reject = iframeReject;
        onWillStart(this.willStart.bind(this));
        onMounted(() => {
            this.waitIframeLoaded();
        });
        this.dialogService = useService("dialog");
    }
    getPdfUrl() {
        return "/web/content/" + this.model + "/" + this.res_id + "/data";
    }
    async willStart() {
        this.info = await this.orm.call(this.model, "get_info", [[this.res_id]]);
    }
    waitIframeLoaded() {
        var error = this.iframe.el.contentDocument.getElementById("errorWrapper");
        if (error && window.getComputedStyle(error).display !== "none") {
            this.iframeLoaded.resolve();
            return this.dialogService.add(AlertDialog, {
                body: _t("Need a valid PDF to add signature fields !"),
            });
        }
        var nbPages =
            this.iframe.el.contentDocument.getElementsByClassName("page").length;
        var nbLayers =
            this.iframe.el.contentDocument.getElementsByClassName(
                "endOfContent"
            ).length;
        if (nbPages > 0 && nbLayers > 0) {
            this.postIframeFields();
            this.reviewFields();
        } else {
            var self = this;
            setTimeout(function () {
                self.waitIframeLoaded();
            }, 50);
        }
    }
    reviewFields() {
        if (
            this.iframe.el.contentDocument.getElementsByClassName("o_sign_oca_ready")
                .length === 0
        ) {
            this.postIframeFields();
        } else {
            // Ensure fields are properly initialized
            this.ensureFieldsInitialized();
        }
        this.reviewFieldsTimeout = setTimeout(this.reviewFields.bind(this), 1000);
    }

    ensureFieldsInitialized() {
        // Check if any fields need re-initialization
        var self = this;
        $.each(this.info.items, (key) => {
            var item = this.info.items[key];
            if (item.role_id === this.info.role_id && !this.items[item.id]) {
                // Field was not properly initialized, re-add it
                this.postIframeField(item);
            }
        });
    }
    postIframeFields() {
        this.iframe.el.contentDocument
            .getElementById("viewerContainer")
            .addEventListener(
                "drop",
                (e) => {
                    e.stopImmediatePropagation();
                    e.stopPropagation();
                },
                true
            );
        var iframeCss = document.createElement("link");
        iframeCss.setAttribute("rel", "stylesheet");
        iframeCss.setAttribute("href", "/sign_oca/get_assets.css");

        var iframeJs = document.createElement("script");
        iframeJs.setAttribute("type", "text/javascript");
        iframeJs.setAttribute("src", "/sign_oca/get_assets.js");
        this.iframe.el.contentDocument
            .getElementsByTagName("head")[0]
            .append(iframeCss);
        this.iframe.el.contentDocument.getElementsByTagName("head")[0].append(iframeJs);

        // Wait for assets to load before adding fields
        var self = this;
        setTimeout(function () {
            // Ensure all pages are loaded before adding fields
            var maxRetries = 50;
            var retry = 0;
            
            function addFieldsWhenReady() {
                var pages = self.iframe.el.contentDocument.getElementsByClassName("page");
                var expectedPages = Math.max(1, Object.keys(self.info.items).length > 0 ? 
                    Math.max(...Object.values(self.info.items).map(item => item.page)) : 1);
                
                if (pages.length >= expectedPages || retry >= maxRetries) {
                    $.each(self.info.items, (key) => {
                        self.postIframeField(self.info.items[key]);
                    });
                    
                    if (pages.length > 0) {
                        $(pages[0]).append($("<div class='o_sign_oca_ready'/>"));
                    }

                    $(self.iframe.el.contentDocument.getElementById("viewer")).addClass(
                        "sign_oca_ready"
                    );
                    self.iframeLoaded.resolve();
                } else {
                    retry++;
                    setTimeout(addFieldsWhenReady, 50);
                }
            }
            
            addFieldsWhenReady();
        }, 100);
    }
    postIframeField(item) {
        if (this.items[item.id]) {
            this.items[item.id].remove();
        }
        var page =
            this.iframe.el.contentDocument.getElementsByClassName("page")[
                item.page - 1
            ];
        
        if (!page) {
            console.warn("Page " + item.page + " not found for item " + item.id);
            return null;
        }
        
        var signatureItem = $(
            renderToString(this.field_template, {
                ...item,
                role_id: this.info.role_id,
            })
        );
        
        if (signatureItem && signatureItem[0]) {
            page.append(signatureItem[0]);
            this.items[item.id] = signatureItem[0];
            
            // Make sure the field is visible and clickable
            signatureItem[0].style.pointerEvents = 'auto';
            signatureItem[0].style.zIndex = '1000';
            
            return signatureItem;
        }
        
        return null;
    }
}
SignOcaPdfCommon.template = "sign_oca.SignOcaPdfCommon";
SignOcaPdfCommon.props = [];
